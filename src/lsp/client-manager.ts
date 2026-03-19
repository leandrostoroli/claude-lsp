/**
 * LSP client manager — spawns and manages LSP server processes.
 *
 * Each language gets its own client instance, started lazily on first request.
 * Handles the full LSP lifecycle and graceful shutdown of all servers.
 */

import type { ClaudeLspConfig } from '../config/types.js';
import { StdioLspClient } from './client.js';

const SHUTDOWN_TIMEOUT_MS = 5000;

export class LspClientManager {
  private clients = new Map<string, StdioLspClient>();
  private starting = new Map<string, Promise<StdioLspClient>>();
  private config: ClaudeLspConfig;
  private workspaceRoot: string;
  private shutdownHandlersRegistered = false;

  constructor(config: ClaudeLspConfig, workspaceRoot: string) {
    this.config = config;
    this.workspaceRoot = workspaceRoot;
  }

  /**
   * Get or lazily start the LSP client for a language.
   * Resolves aliases before looking up server configs.
   * Throws if no server is configured for the language.
   */
  async getClient(language: string): Promise<StdioLspClient> {
    const canonical = this.resolveLanguage(language);

    // Return existing live client
    const existing = this.clients.get(canonical);
    if (existing?.isInitialized()) {
      return existing;
    }

    // If a start is already in progress, wait for it
    const inProgress = this.starting.get(canonical);
    if (inProgress) {
      return inProgress;
    }

    // Start a new client
    const startPromise = this.startClient(canonical);
    this.starting.set(canonical, startPromise);

    try {
      const client = await startPromise;
      return client;
    } finally {
      this.starting.delete(canonical);
    }
  }

  /** Get a list of currently active (initialized) language clients. */
  getActiveLanguages(): string[] {
    const languages: string[] = [];
    for (const [lang, client] of this.clients) {
      if (client.isInitialized()) {
        languages.push(lang);
      }
    }
    return languages;
  }

  /** Check if a language has an active client. */
  hasClient(language: string): boolean {
    const canonical = this.resolveLanguage(language);
    const client = this.clients.get(canonical);
    return client?.isInitialized() ?? false;
  }

  /** Update configuration. Does not restart existing clients. */
  updateConfig(config: ClaudeLspConfig): void {
    this.config = config;
  }

  /**
   * Register SIGTERM/SIGINT/stdin-close handlers to shut down all servers
   * when the MCP process exits. Call this once during startup.
   */
  registerShutdownHandlers(): void {
    if (this.shutdownHandlersRegistered) return;
    this.shutdownHandlersRegistered = true;

    const shutdown = () => {
      // Use void to explicitly ignore the promise — we're in a signal handler
      void this.shutdownAll();
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);

    // Detect stdio close (parent process died)
    process.stdin.on('close', shutdown);
  }

  /**
   * Gracefully shut down all active language servers.
   * Sends shutdown + exit to each, with a timeout to force-kill stragglers.
   */
  async shutdownAll(): Promise<void> {
    const clients = [...this.clients.values()];
    if (clients.length === 0) return;

    // Attempt graceful shutdown of all clients in parallel
    const shutdownPromises = clients.map(async (client) => {
      try {
        await Promise.race([
          client.shutdown(),
          timeout(SHUTDOWN_TIMEOUT_MS),
        ]);
      } catch {
        // Graceful shutdown failed or timed out; force-kill below
      }
    });

    await Promise.allSettled(shutdownPromises);

    // Force-kill any that didn't exit cleanly
    for (const client of clients) {
      if (client.isInitialized()) {
        client.kill();
      }
    }

    this.clients.clear();
  }

  // ── Private ──────────────────────────────────────────────────────────

  /** Resolve a language identifier through aliases. */
  private resolveLanguage(language: string): string {
    return this.config.aliases?.[language] ?? language;
  }

  /** Start a new client for the given canonical language. */
  private async startClient(language: string): Promise<StdioLspClient> {
    const serverConfig = this.config.servers[language];
    if (!serverConfig) {
      throw new Error(
        `No LSP server configured for language '${language}'. ` +
        `Available: ${Object.keys(this.config.servers).join(', ') || 'none'}`,
      );
    }

    const client = new StdioLspClient({
      config: serverConfig,
      language,
      workspaceRoot: this.workspaceRoot,
    });

    await client.start();
    this.clients.set(language, client);
    return client;
  }
}

/** Create a promise that rejects after ms milliseconds. */
function timeout(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Shutdown timed out')), ms);
  });
}
