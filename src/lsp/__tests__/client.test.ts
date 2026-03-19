import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { Writable, Readable } from 'node:stream';

// Mock child_process.spawn before importing the module under test
const mockSpawn = vi.fn();
vi.mock('node:child_process', () => ({
  spawn: (...args: unknown[]) => mockSpawn(...args),
}));

// Mock fs/promises for ensureDocumentOpen
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn().mockResolvedValue('file content'),
}));

import { StdioLspClient, fileToUri, uriToFile } from '../client.js';
import type { LspServerConfig } from '../../config/types.js';

/** Create a mock child process with stdin/stdout/stderr streams. */
function createMockProcess() {
  const stdin = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  const stdout = new Readable({ read() {} });
  const stderr = new Readable({ read() {} });
  const proc = new EventEmitter() as EventEmitter & {
    stdin: Writable;
    stdout: Readable;
    stderr: Readable;
    pid: number;
    kill: ReturnType<typeof vi.fn>;
  };
  proc.stdin = stdin;
  proc.stdout = stdout;
  proc.stderr = stderr;
  proc.pid = 12345;
  proc.kill = vi.fn();
  return proc;
}

/** Write a JSON-RPC response into the mock process's stdout. */
function sendResponse(
  proc: ReturnType<typeof createMockProcess>,
  id: number,
  result: unknown,
) {
  const body = JSON.stringify({ jsonrpc: '2.0', id, result });
  const header = `Content-Length: ${Buffer.byteLength(body, 'utf-8')}\r\n\r\n`;
  proc.stdout.push(header + body);
}

/** Write a JSON-RPC notification into the mock process's stdout. */
function sendNotification(
  proc: ReturnType<typeof createMockProcess>,
  method: string,
  params: unknown,
) {
  const body = JSON.stringify({ jsonrpc: '2.0', method, params });
  const header = `Content-Length: ${Buffer.byteLength(body, 'utf-8')}\r\n\r\n`;
  proc.stdout.push(header + body);
}

/** Capture messages written to stdin and parse them. */
function captureStdinMessages(proc: ReturnType<typeof createMockProcess>) {
  const messages: Array<Record<string, unknown>> = [];
  let buffer = '';

  const origWrite = proc.stdin.write.bind(proc.stdin);
  proc.stdin.write = function (
    chunk: unknown,
    encodingOrCallback?: BufferEncoding | ((error?: Error | null) => void),
    callback?: (error?: Error | null) => void,
  ): boolean {
    buffer += String(chunk);

    // Try to extract complete messages
    while (true) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;

      const header = buffer.slice(0, headerEnd);
      const match = header.match(/Content-Length:\s*(\d+)/i);
      if (!match) {
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }

      const contentLength = parseInt(match[1], 10);
      const bodyStart = headerEnd + 4;
      const bodyEnd = bodyStart + contentLength;

      if (buffer.length < bodyEnd) break;

      const body = buffer.slice(bodyStart, bodyEnd);
      buffer = buffer.slice(bodyEnd);

      try {
        messages.push(JSON.parse(body));
      } catch {
        // ignore
      }
    }

    if (typeof encodingOrCallback === 'function') {
      return origWrite(chunk as string, encodingOrCallback);
    }
    return origWrite(chunk as string, encodingOrCallback ?? 'utf-8', callback);
  } as typeof proc.stdin.write;

  return messages;
}

const testConfig: LspServerConfig = {
  command: 'test-lsp-server',
  args: ['--stdio'],
};

describe('StdioLspClient', () => {
  let proc: ReturnType<typeof createMockProcess>;
  let client: StdioLspClient;

  beforeEach(() => {
    proc = createMockProcess();
    mockSpawn.mockReturnValue(proc);
    client = new StdioLspClient({
      config: testConfig,
      language: 'typescript',
      workspaceRoot: '/workspace',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('start()', () => {
    it('spawns the server process with correct args', async () => {
      const messages = captureStdinMessages(proc);

      const startPromise = client.start();

      // Wait for the initialize request to be written
      await vi.waitFor(() => {
        expect(messages.length).toBeGreaterThanOrEqual(1);
      });

      // The first message should be the initialize request
      expect(messages[0]).toMatchObject({
        jsonrpc: '2.0',
        method: 'initialize',
      });

      // Respond to initialize
      sendResponse(proc, messages[0].id as number, {
        capabilities: {},
      });

      await startPromise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'test-lsp-server',
        ['--stdio'],
        expect.objectContaining({
          stdio: ['pipe', 'pipe', 'pipe'],
          cwd: '/workspace',
        }),
      );
    });

    it('sends initialized notification after init response', async () => {
      const messages = captureStdinMessages(proc);
      const startPromise = client.start();

      await vi.waitFor(() => {
        expect(messages.length).toBeGreaterThanOrEqual(1);
      });

      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await startPromise;

      // Second message should be the initialized notification
      expect(messages[1]).toMatchObject({
        jsonrpc: '2.0',
        method: 'initialized',
      });
      expect(messages[1]).not.toHaveProperty('id');
    });

    it('sets isInitialized to true after start', async () => {
      expect(client.isInitialized()).toBe(false);

      const messages = captureStdinMessages(proc);
      const startPromise = client.start();

      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await startPromise;

      expect(client.isInitialized()).toBe(true);
    });

    it('is idempotent — second call is a no-op', async () => {
      const messages = captureStdinMessages(proc);
      const p = client.start();

      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;

      // Second start should return immediately
      await client.start();
      expect(mockSpawn).toHaveBeenCalledTimes(1);
    });

    it('passes initializationOptions from config', async () => {
      const configWithInit: LspServerConfig = {
        command: 'test-lsp-server',
        args: ['--stdio'],
        initializationOptions: { enableSuggestions: true },
      };

      client = new StdioLspClient({
        config: configWithInit,
        language: 'typescript',
        workspaceRoot: '/workspace',
      });

      proc = createMockProcess();
      mockSpawn.mockReturnValue(proc);

      const messages = captureStdinMessages(proc);
      const startPromise = client.start();

      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));

      const initParams = messages[0].params as Record<string, unknown>;
      expect(initParams.initializationOptions).toEqual({ enableSuggestions: true });

      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await startPromise;
    });

    it('passes env from config to spawn', async () => {
      const configWithEnv: LspServerConfig = {
        command: 'test-lsp-server',
        args: [],
        env: { NODE_ENV: 'test', FOO: 'bar' },
      };

      client = new StdioLspClient({
        config: configWithEnv,
        language: 'typescript',
        workspaceRoot: '/workspace',
      });

      proc = createMockProcess();
      mockSpawn.mockReturnValue(proc);

      const messages = captureStdinMessages(proc);
      const startPromise = client.start();

      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await startPromise;

      // Find the spawn call for this test (the most recent one)
      const lastCall = mockSpawn.mock.calls[mockSpawn.mock.calls.length - 1];
      const spawnEnv = lastCall[2].env;
      expect(spawnEnv.NODE_ENV).toBe('test');
      expect(spawnEnv.FOO).toBe('bar');
    });
  });

  describe('shutdown()', () => {
    async function startClient() {
      const messages = captureStdinMessages(proc);
      const p = client.start();
      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;
      return messages;
    }

    it('sends shutdown request followed by exit notification', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      const shutdownPromise = client.shutdown();

      // Wait for shutdown request
      await vi.waitFor(() => {
        expect(messages.length).toBeGreaterThan(prevLength);
      });

      const shutdownReq = messages[prevLength];
      expect(shutdownReq).toMatchObject({
        jsonrpc: '2.0',
        method: 'shutdown',
      });

      // Respond to shutdown
      sendResponse(proc, shutdownReq.id as number, null);

      await shutdownPromise;

      // exit notification should follow
      const exitNotif = messages[prevLength + 1];
      expect(exitNotif).toMatchObject({
        jsonrpc: '2.0',
        method: 'exit',
      });
    });

    it('closes open documents before shutdown', async () => {
      const messages = await startClient();

      // Open a document
      await client.openDocument('file:///workspace/test.ts', 'const x = 1;');
      const prevLength = messages.length;

      const shutdownPromise = client.shutdown();

      await vi.waitFor(() => expect(messages.length).toBeGreaterThan(prevLength));

      // First message after our marker should be didClose
      const didCloseMsg = messages[prevLength];
      expect(didCloseMsg).toMatchObject({
        jsonrpc: '2.0',
        method: 'textDocument/didClose',
      });

      // Then shutdown request
      const shutdownMsg = messages.find(
        (m, i) => i > prevLength && m.method === 'shutdown',
      );
      expect(shutdownMsg).toBeDefined();

      sendResponse(proc, shutdownMsg!.id as number, null);
      await shutdownPromise;
    });

    it('is safe to call when not initialized', async () => {
      await expect(client.shutdown()).resolves.toBeUndefined();
    });

    it('sets isInitialized to false', async () => {
      await startClient();
      const messages = captureStdinMessages(proc);

      const shutdownPromise = client.shutdown();
      await vi.waitFor(() =>
        expect(messages.some(m => m.method === 'shutdown')).toBe(true),
      );
      const shutdownMsg = messages.find(m => m.method === 'shutdown')!;
      sendResponse(proc, shutdownMsg.id as number, null);
      await shutdownPromise;

      expect(client.isInitialized()).toBe(false);
    });
  });

  describe('kill()', () => {
    it('sends SIGKILL to the process', async () => {
      const messages = captureStdinMessages(proc);
      const p = client.start();
      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;

      client.kill();

      expect(proc.kill).toHaveBeenCalledWith('SIGKILL');
      expect(client.isInitialized()).toBe(false);
    });
  });

  describe('document tracking', () => {
    async function startClient() {
      const messages = captureStdinMessages(proc);
      const p = client.start();
      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;
      return messages;
    }

    it('sends didOpen on openDocument', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      await client.openDocument('file:///workspace/test.ts', 'const x = 1;');

      expect(messages[prevLength]).toMatchObject({
        jsonrpc: '2.0',
        method: 'textDocument/didOpen',
        params: {
          textDocument: {
            uri: 'file:///workspace/test.ts',
            languageId: 'typescript',
            version: 1,
            text: 'const x = 1;',
          },
        },
      });
    });

    it('does not send duplicate didOpen for the same URI', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      await client.openDocument('file:///workspace/test.ts', 'const x = 1;');
      await client.openDocument('file:///workspace/test.ts', 'const x = 2;');

      const didOpenMessages = messages
        .slice(prevLength)
        .filter((m) => m.method === 'textDocument/didOpen');
      expect(didOpenMessages).toHaveLength(1);
    });

    it('sends didClose on closeDocument', async () => {
      const messages = await startClient();

      await client.openDocument('file:///workspace/test.ts', 'const x = 1;');
      const prevLength = messages.length;

      await client.closeDocument('file:///workspace/test.ts');

      expect(messages[prevLength]).toMatchObject({
        jsonrpc: '2.0',
        method: 'textDocument/didClose',
        params: {
          textDocument: { uri: 'file:///workspace/test.ts' },
        },
      });
    });

    it('does not send didClose for unopened documents', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      await client.closeDocument('file:///workspace/unknown.ts');

      // No new messages should have been sent
      expect(messages.length).toBe(prevLength);
    });
  });

  describe('diagnostics store', () => {
    async function startClient() {
      const messages = captureStdinMessages(proc);
      const p = client.start();
      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;
    }

    it('stores diagnostics from publishDiagnostics notification', async () => {
      await startClient();

      sendNotification(proc, 'textDocument/publishDiagnostics', {
        uri: 'file:///workspace/test.ts',
        diagnostics: [
          {
            range: {
              start: { line: 0, character: 0 },
              end: { line: 0, character: 5 },
            },
            message: 'test error',
            severity: 1,
          },
        ],
      });

      // Allow event loop to process the notification
      await new Promise((r) => setTimeout(r, 10));

      const diags = await client.diagnostics('/workspace/test.ts');
      expect(diags.size).toBe(1);
      expect(diags.get('/workspace/test.ts')).toHaveLength(1);
      expect(diags.get('/workspace/test.ts')![0].message).toBe('test error');
    });

    it('returns empty map when no diagnostics for file', async () => {
      await startClient();

      const diags = await client.diagnostics('/workspace/missing.ts');
      expect(diags.size).toBe(0);
    });

    it('returns all diagnostics when no file specified', async () => {
      await startClient();

      sendNotification(proc, 'textDocument/publishDiagnostics', {
        uri: 'file:///workspace/a.ts',
        diagnostics: [
          {
            range: {
              start: { line: 0, character: 0 },
              end: { line: 0, character: 5 },
            },
            message: 'error in a',
            severity: 1,
          },
        ],
      });

      sendNotification(proc, 'textDocument/publishDiagnostics', {
        uri: 'file:///workspace/b.ts',
        diagnostics: [
          {
            range: {
              start: { line: 1, character: 0 },
              end: { line: 1, character: 5 },
            },
            message: 'error in b',
            severity: 2,
          },
        ],
      });

      await new Promise((r) => setTimeout(r, 10));

      const diags = await client.diagnostics();
      expect(diags.size).toBe(2);
    });
  });

  describe('process exit handling', () => {
    it('rejects pending requests when process exits', async () => {
      const messages = captureStdinMessages(proc);
      const p = client.start();
      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;

      // Send a request but don't respond — then simulate process exit
      const hoverPromise = client.hover('/workspace/test.ts', 0, 0);

      await vi.waitFor(() =>
        expect(messages.some(m => m.method === 'textDocument/hover')).toBe(true),
      );

      proc.emit('exit', 1);

      await expect(hoverPromise).rejects.toThrow('LSP server exited');
    });
  });

  describe('LSP request methods', () => {
    async function startClient() {
      const messages = captureStdinMessages(proc);
      const p = client.start();
      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;
      return messages;
    }

    it('hover sends correct LSP params', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      const hoverPromise = client.hover('/workspace/test.ts', 5, 10);

      await vi.waitFor(() => {
        const hoverMsg = messages.slice(prevLength).find(m => m.method === 'textDocument/hover');
        expect(hoverMsg).toBeDefined();
      });

      const hoverMsg = messages.slice(prevLength).find(m => m.method === 'textDocument/hover')!;
      expect((hoverMsg.params as Record<string, unknown>)).toMatchObject({
        textDocument: { uri: 'file:///workspace/test.ts' },
        position: { line: 5, character: 10 },
      });

      sendResponse(proc, hoverMsg.id as number, {
        contents: { kind: 'markdown', value: 'test hover' },
      });

      const result = await hoverPromise;
      expect(result).toMatchObject({
        contents: { kind: 'markdown', value: 'test hover' },
      });
    });

    it('gotoDefinition returns null when server returns null', async () => {
      const messages = await startClient();

      const defPromise = client.gotoDefinition('/workspace/test.ts', 1, 2);

      await vi.waitFor(() =>
        expect(messages.some(m => m.method === 'textDocument/definition')).toBe(true),
      );

      const defMsg = messages.find(m => m.method === 'textDocument/definition')!;
      sendResponse(proc, defMsg.id as number, null);

      const result = await defPromise;
      expect(result).toBeNull();
    });

    it('findReferences returns empty array when server returns null', async () => {
      const messages = await startClient();

      const refsPromise = client.findReferences('/workspace/test.ts', 1, 2);

      await vi.waitFor(() =>
        expect(messages.some(m => m.method === 'textDocument/references')).toBe(true),
      );

      const refsMsg = messages.find(m => m.method === 'textDocument/references')!;
      sendResponse(proc, refsMsg.id as number, null);

      const result = await refsPromise;
      expect(result).toEqual([]);
    });

    it('workspaceSymbol sends query parameter', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      const symPromise = client.workspaceSymbol('MyClass');

      await vi.waitFor(() => {
        const symMsg = messages.slice(prevLength).find(m => m.method === 'workspace/symbol');
        expect(symMsg).toBeDefined();
      });

      const symMsg = messages.slice(prevLength).find(m => m.method === 'workspace/symbol')!;
      expect((symMsg.params as Record<string, unknown>).query).toBe('MyClass');

      sendResponse(proc, symMsg.id as number, []);

      const result = await symPromise;
      expect(result).toEqual([]);
    });

    it('documentSymbols sends file URI', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      const symPromise = client.documentSymbols('/workspace/test.ts');

      await vi.waitFor(() => {
        const symMsg = messages.slice(prevLength).find(
          m => m.method === 'textDocument/documentSymbol',
        );
        expect(symMsg).toBeDefined();
      });

      const symMsg = messages.slice(prevLength).find(
        m => m.method === 'textDocument/documentSymbol',
      )!;
      expect((symMsg.params as Record<string, unknown>)).toMatchObject({
        textDocument: { uri: 'file:///workspace/test.ts' },
      });

      sendResponse(proc, symMsg.id as number, []);

      const result = await symPromise;
      expect(result).toEqual([]);
    });

    it('handles LSP error responses', async () => {
      const messages = await startClient();

      const hoverPromise = client.hover('/workspace/test.ts', 0, 0);

      await vi.waitFor(() =>
        expect(messages.some(m => m.method === 'textDocument/hover')).toBe(true),
      );

      const hoverMsg = messages.find(m => m.method === 'textDocument/hover')!;

      // Send an error response
      const body = JSON.stringify({
        jsonrpc: '2.0',
        id: hoverMsg.id,
        error: { code: -32601, message: 'Method not found' },
      });
      const header = `Content-Length: ${Buffer.byteLength(body, 'utf-8')}\r\n\r\n`;
      proc.stdout.push(header + body);

      await expect(hoverPromise).rejects.toThrow('LSP error -32601: Method not found');
    });
  });

  describe('JSON-RPC message parsing', () => {
    async function startClient() {
      const messages = captureStdinMessages(proc);
      const p = client.start();
      await vi.waitFor(() => expect(messages.length).toBeGreaterThanOrEqual(1));
      sendResponse(proc, messages[0].id as number, { capabilities: {} });
      await p;
      return messages;
    }

    it('handles messages split across multiple chunks', async () => {
      const messages = await startClient();
      const prevLength = messages.length;

      const hoverPromise = client.hover('/workspace/test.ts', 0, 0);

      // Wait for the hover request to appear
      await vi.waitFor(() => {
        const hoverMsg = messages.slice(prevLength).find(m => m.method === 'textDocument/hover');
        expect(hoverMsg).toBeDefined();
      });

      const hoverMsg = messages.slice(prevLength).find(m => m.method === 'textDocument/hover')!;
      const hoverId = hoverMsg.id as number;

      // Build a response but send it in two chunks
      const body = JSON.stringify({
        jsonrpc: '2.0',
        id: hoverId,
        result: { contents: { kind: 'markdown', value: 'split result' } },
      });
      const full = `Content-Length: ${Buffer.byteLength(body, 'utf-8')}\r\n\r\n${body}`;
      const mid = Math.floor(full.length / 2);

      proc.stdout.push(full.slice(0, mid));
      proc.stdout.push(full.slice(mid));

      const result = await hoverPromise;
      expect(result).toMatchObject({
        contents: { kind: 'markdown', value: 'split result' },
      });
    });
  });
});

describe('URI helpers', () => {
  it('fileToUri converts absolute path', () => {
    expect(fileToUri('/workspace/test.ts')).toBe('file:///workspace/test.ts');
  });

  it('uriToFile strips file:// prefix', () => {
    expect(uriToFile('file:///workspace/test.ts')).toBe('/workspace/test.ts');
  });

  it('uriToFile returns non-file URIs unchanged', () => {
    expect(uriToFile('/workspace/test.ts')).toBe('/workspace/test.ts');
  });
});
