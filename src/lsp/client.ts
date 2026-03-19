/**
 * LSP client — manages a single language server process over stdio.
 *
 * Speaks JSON-RPC 2.0 over the process's stdin/stdout.
 * Implements the LspClient interface used by tool handlers.
 */

import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import type {
  Diagnostic,
  DocumentSymbol,
  Hover,
  Location,
  SymbolInformation,
} from 'vscode-languageserver-protocol';
import type { LspClient } from './types.js';
import type { LspServerConfig } from '../config/types.js';
import { DiagnosticsStore } from './diagnostics-store.js';
import { fileToUri, uriToFile } from './uri.js';

/** Options for creating an LSP client. */
export interface LspClientOptions {
  config: LspServerConfig;
  language: string;
  workspaceRoot: string;
}

/** JSON-RPC 2.0 message types. */
interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown;
}

interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

type PendingRequest = {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
};

/**
 * Concrete LSP client that communicates with a language server over stdio.
 */
export class StdioLspClient implements LspClient {
  private process: ChildProcess | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private buffer = '';
  private initialized = false;
  private diagnosticStore = new DiagnosticsStore();
  private openDocuments = new Set<string>();

  readonly language: string;
  private readonly config: LspServerConfig;
  private readonly workspaceRoot: string;

  constructor(options: LspClientOptions) {
    this.config = options.config;
    this.language = options.language;
    this.workspaceRoot = options.workspaceRoot;
  }

  /** Start the server process and run the LSP initialize handshake. */
  async start(): Promise<void> {
    if (this.initialized) return;

    const env = { ...process.env, ...this.config.env };
    this.process = spawn(this.config.command, this.config.args ?? [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env,
      cwd: this.workspaceRoot,
    });

    this.process.stdout!.on('data', (chunk: Buffer) => {
      this.handleData(chunk.toString('utf-8'));
    });

    this.process.stderr!.on('data', (chunk: Buffer) => {
      // Log server stderr for debugging but don't treat as fatal
      process.stderr.write(`[${this.language}] ${chunk.toString('utf-8')}`);
    });

    this.process.on('exit', (code) => {
      // Reject all pending requests when the process exits
      for (const [, pending] of this.pending) {
        pending.reject(new Error(`LSP server exited with code ${code}`));
      }
      this.pending.clear();
      this.process = null;
      this.initialized = false;
    });

    // LSP initialize handshake
    const initResult = await this.sendRequest('initialize', {
      processId: process.pid,
      capabilities: {},
      rootUri: `file://${this.workspaceRoot}`,
      workspaceFolders: [
        {
          uri: `file://${this.workspaceRoot}`,
          name: this.workspaceRoot.split('/').pop() ?? 'workspace',
        },
      ],
      initializationOptions: this.config.initializationOptions ?? {},
    });

    // Send initialized notification
    this.sendNotification('initialized', {});
    this.initialized = true;

    return initResult as undefined;
  }

  /** Check if the client has been initialized. */
  isInitialized(): boolean {
    return this.initialized;
  }

  /** Gracefully shut down the server: shutdown request + exit notification. */
  async shutdown(): Promise<void> {
    if (!this.process || !this.initialized) return;

    // Close all open documents first
    for (const uri of this.openDocuments) {
      this.sendNotification('textDocument/didClose', {
        textDocument: { uri },
      });
    }
    this.openDocuments.clear();

    try {
      await this.sendRequest('shutdown', null);
    } catch {
      // Server may have already exited
    }

    this.sendNotification('exit', undefined);
    this.initialized = false;
  }

  /** Force-kill the server process. */
  kill(): void {
    if (this.process) {
      this.process.kill('SIGKILL');
      this.process = null;
      this.initialized = false;
    }
  }

  /** Notify the server that a document is open. */
  async openDocument(uri: string, text: string, languageId?: string): Promise<void> {
    if (this.openDocuments.has(uri)) return;
    this.openDocuments.add(uri);
    this.sendNotification('textDocument/didOpen', {
      textDocument: {
        uri,
        languageId: languageId ?? this.language,
        version: 1,
        text,
      },
    });
  }

  /** Notify the server that a document is closed. */
  async closeDocument(uri: string): Promise<void> {
    if (!this.openDocuments.has(uri)) return;
    this.openDocuments.delete(uri);
    this.sendNotification('textDocument/didClose', {
      textDocument: { uri },
    });
  }

  // ── LspClient interface ──────────────────────────────────────────────

  async gotoDefinition(
    file: string,
    line: number,
    column: number,
  ): Promise<Location | Location[] | null> {
    await this.ensureDocumentOpen(file);
    const result = await this.sendRequest('textDocument/definition', {
      textDocument: { uri: fileToUri(file) },
      position: { line, character: column },
    });
    if (!result) return null;
    return result as Location | Location[];
  }

  async findReferences(
    file: string,
    line: number,
    column: number,
  ): Promise<Location[]> {
    await this.ensureDocumentOpen(file);
    const result = await this.sendRequest('textDocument/references', {
      textDocument: { uri: fileToUri(file) },
      position: { line, character: column },
      context: { includeDeclaration: true },
    });
    return (result as Location[] | null) ?? [];
  }

  async hover(
    file: string,
    line: number,
    column: number,
  ): Promise<Hover | null> {
    await this.ensureDocumentOpen(file);
    const result = await this.sendRequest('textDocument/hover', {
      textDocument: { uri: fileToUri(file) },
      position: { line, character: column },
    });
    return (result as Hover | null) ?? null;
  }

  async workspaceSymbol(query: string): Promise<SymbolInformation[]> {
    const result = await this.sendRequest('workspace/symbol', { query });
    return (result as SymbolInformation[] | null) ?? [];
  }

  async documentSymbols(
    file: string,
  ): Promise<DocumentSymbol[] | SymbolInformation[]> {
    await this.ensureDocumentOpen(file);
    const result = await this.sendRequest('textDocument/documentSymbol', {
      textDocument: { uri: fileToUri(file) },
    });
    return (result as DocumentSymbol[] | SymbolInformation[] | null) ?? [];
  }

  async diagnostics(file?: string): Promise<Map<string, Diagnostic[]>> {
    if (file) {
      const uri = fileToUri(file);
      const fileDiags = this.diagnosticStore.get(uri);
      const result = new Map<string, Diagnostic[]>();
      if (fileDiags && fileDiags.length > 0) {
        result.set(file, fileDiags);
      }
      return result;
    }
    // Return all diagnostics, converting URIs back to file paths
    const result = new Map<string, Diagnostic[]>();
    for (const [uri, diags] of this.diagnosticStore.getAll()) {
      if (diags.length > 0) {
        result.set(uriToFile(uri), diags);
      }
    }
    return result;
  }

  // ── Private helpers ──────────────────────────────────────────────────

  /** Open a document if not already tracked as open. */
  private async ensureDocumentOpen(file: string): Promise<void> {
    const uri = fileToUri(file);
    if (this.openDocuments.has(uri)) return;
    const { readFile } = await import('node:fs/promises');
    try {
      const text = await readFile(file, 'utf-8');
      await this.openDocument(uri, text);
    } catch {
      // If we can't read the file, still try the LSP request — the server
      // may have its own file reading capability.
    }
  }

  /** Send a JSON-RPC request and wait for the response. */
  private sendRequest(method: string, params: unknown): Promise<unknown> {
    if (!this.process?.stdin?.writable) {
      return Promise.reject(new Error('LSP server process is not running'));
    }

    const id = this.nextId++;
    const request: JsonRpcRequest = { jsonrpc: '2.0', id, method, params };

    return new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.writeMessage(request);
    });
  }

  /** Send a JSON-RPC notification (no response expected). */
  private sendNotification(method: string, params: unknown): void {
    if (!this.process?.stdin?.writable) return;
    const notification: JsonRpcNotification = { jsonrpc: '2.0', method, params };
    this.writeMessage(notification);
  }

  /** Write an LSP message with Content-Length header. */
  private writeMessage(message: JsonRpcRequest | JsonRpcNotification): void {
    const body = JSON.stringify(message);
    const header = `Content-Length: ${Buffer.byteLength(body, 'utf-8')}\r\n\r\n`;
    this.process!.stdin!.write(header + body);
  }

  /** Handle raw data from stdout, buffering until complete messages arrive. */
  private handleData(data: string): void {
    this.buffer += data;

    while (true) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;

      const header = this.buffer.slice(0, headerEnd);
      const match = header.match(/Content-Length:\s*(\d+)/i);
      if (!match) {
        // Skip malformed header
        this.buffer = this.buffer.slice(headerEnd + 4);
        continue;
      }

      const contentLength = parseInt(match[1], 10);
      const bodyStart = headerEnd + 4;
      const bodyEnd = bodyStart + contentLength;

      if (this.buffer.length < bodyEnd) break; // Wait for more data

      const body = this.buffer.slice(bodyStart, bodyEnd);
      this.buffer = this.buffer.slice(bodyEnd);

      try {
        const message = JSON.parse(body) as Record<string, unknown>;
        this.handleMessage(message);
      } catch {
        // Skip malformed JSON
      }
    }
  }

  /** Dispatch a parsed JSON-RPC message. */
  private handleMessage(message: Record<string, unknown>): void {
    // Response to a request we sent
    if ('id' in message && typeof message.id === 'number') {
      const pending = this.pending.get(message.id);
      if (pending) {
        this.pending.delete(message.id);
        const response = message as unknown as JsonRpcResponse;
        if (response.error) {
          pending.reject(
            new Error(`LSP error ${response.error.code}: ${response.error.message}`),
          );
        } else {
          pending.resolve(response.result);
        }
      }
      return;
    }

    // Server notification
    if ('method' in message && typeof message.method === 'string') {
      this.handleNotification(message.method, message.params);
    }
  }

  /** Handle server-initiated notifications. */
  private handleNotification(method: string, params: unknown): void {
    if (method === 'textDocument/publishDiagnostics') {
      const p = params as { uri: string; diagnostics: Diagnostic[] };
      this.diagnosticStore.set(p.uri, p.diagnostics);
    }
    // Other notifications are silently ignored for now
  }
}

// Re-export URI helpers for backwards compatibility
export { fileToUri, uriToFile } from './uri.js';
