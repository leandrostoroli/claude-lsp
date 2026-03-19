/**
 * Workspace cache — persists workspace-level data to disk for faster reopens.
 *
 * Cache location: ~/.claude-lsp/cache/<project-hash>/
 *
 * Stores:
 * - Which files have been opened (file tracker state)
 * - Document symbol caches
 * - Last-known diagnostics
 *
 * On session restart, the cache enables pre-warming the LSP server
 * by re-opening previously used files. Cache entries are invalidated
 * when file modification times change.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { Diagnostic } from 'vscode-languageserver-protocol';
import type { DocumentSymbolResult } from '../tools/symbols.js';
import { FileTracker } from './file-tracker.js';
import type { TrackedFile } from './file-tracker.js';

/** Base directory for all workspace caches. */
const CACHE_BASE = join(homedir(), '.claude-lsp', 'cache');

/** Filenames within a project cache directory. */
const FILES = {
  tracker: 'tracked-files.json',
  symbols: 'document-symbols.json',
  diagnostics: 'diagnostics.json',
} as const;

/** Serialized form of the diagnostics cache. */
interface SerializedDiagnostics {
  [file: string]: Diagnostic[];
}

/** Serialized form of the symbols cache. */
interface SerializedSymbols {
  [file: string]: DocumentSymbolResult[];
}

/** Full serialized cache state for a workspace. */
export interface CacheSnapshot {
  trackedFiles: TrackedFile[];
  symbols: SerializedSymbols;
  diagnostics: SerializedDiagnostics;
}

/** Compute a stable hash for a project root path. */
export function projectHash(projectRoot: string): string {
  return createHash('sha256').update(projectRoot).digest('hex').slice(0, 16);
}

/** Get the cache directory path for a project. */
export function cacheDir(projectRoot: string): string {
  return join(CACHE_BASE, projectHash(projectRoot));
}

/**
 * Workspace cache for a single project.
 * Manages persistence of tracked files, symbol outlines, and diagnostics.
 */
export class WorkspaceCache {
  readonly dir: string;
  readonly fileTracker: FileTracker;
  private symbols = new Map<string, DocumentSymbolResult[]>();
  private diagnostics = new Map<string, Diagnostic[]>();

  constructor(projectRoot: string) {
    this.dir = cacheDir(projectRoot);
    this.fileTracker = new FileTracker();
  }

  // --- Symbol cache ---

  /** Cache document symbols for a file. */
  setSymbols(file: string, symbols: DocumentSymbolResult[]): void {
    this.symbols.set(file, symbols);
  }

  /** Get cached document symbols for a file. */
  getSymbols(file: string): DocumentSymbolResult[] | undefined {
    return this.symbols.get(file);
  }

  /** Remove cached symbols for a file. */
  clearSymbols(file: string): void {
    this.symbols.delete(file);
  }

  // --- Diagnostics cache ---

  /** Cache diagnostics for a file. */
  setDiagnostics(file: string, diags: Diagnostic[]): void {
    this.diagnostics.set(file, diags);
  }

  /** Get cached diagnostics for a file. */
  getDiagnostics(file: string): Diagnostic[] | undefined {
    return this.diagnostics.get(file);
  }

  /** Get all cached diagnostics. */
  getAllDiagnostics(): Map<string, Diagnostic[]> {
    return new Map(this.diagnostics);
  }

  /** Remove cached diagnostics for a file. */
  clearDiagnostics(file: string): void {
    this.diagnostics.delete(file);
  }

  // --- Invalidation ---

  /**
   * Invalidate cache entries for files that have changed on disk.
   * Returns the list of invalidated file paths.
   */
  async invalidateStale(): Promise<string[]> {
    const stale = await this.fileTracker.getStaleFiles();

    for (const path of stale) {
      this.symbols.delete(path);
      this.diagnostics.delete(path);
      this.fileTracker.untrack(path);
    }

    return stale;
  }

  /**
   * Get files that should be re-opened to pre-warm the LSP server.
   * Returns only files that are still valid (not stale).
   */
  getFilesToPrewarm(): string[] {
    return this.fileTracker.paths();
  }

  // --- Persistence ---

  /** Save all cache state to disk. */
  async save(): Promise<void> {
    await mkdir(this.dir, { recursive: true });

    const trackerData = JSON.stringify(this.fileTracker.toJSON(), null, 2);
    const symbolsData = JSON.stringify(
      Object.fromEntries(this.symbols),
      null,
      2,
    );
    const diagnosticsData = JSON.stringify(
      Object.fromEntries(this.diagnostics),
      null,
      2,
    );

    await Promise.all([
      writeFile(join(this.dir, FILES.tracker), trackerData, 'utf-8'),
      writeFile(join(this.dir, FILES.symbols), symbolsData, 'utf-8'),
      writeFile(join(this.dir, FILES.diagnostics), diagnosticsData, 'utf-8'),
    ]);
  }

  /** Load cache state from disk. Returns false if no cache exists. */
  async load(): Promise<boolean> {
    try {
      const [trackerRaw, symbolsRaw, diagnosticsRaw] = await Promise.all([
        readFile(join(this.dir, FILES.tracker), 'utf-8'),
        readFile(join(this.dir, FILES.symbols), 'utf-8'),
        readFile(join(this.dir, FILES.diagnostics), 'utf-8'),
      ]);

      const trackerData = JSON.parse(trackerRaw) as TrackedFile[];
      const restored = FileTracker.fromJSON(trackerData);
      for (const entry of restored.getAll()) {
        this.fileTracker.track(entry.path, entry.mtimeMs);
      }

      const symbolsData = JSON.parse(symbolsRaw) as SerializedSymbols;
      for (const [file, syms] of Object.entries(symbolsData)) {
        this.symbols.set(file, syms);
      }

      const diagsData = JSON.parse(diagnosticsRaw) as SerializedDiagnostics;
      for (const [file, diags] of Object.entries(diagsData)) {
        this.diagnostics.set(file, diags);
      }

      return true;
    } catch (err: unknown) {
      if (
        err instanceof Error &&
        'code' in err &&
        (err as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        return false;
      }
      throw err;
    }
  }

  /** Delete the cache directory for this workspace. */
  async clear(): Promise<void> {
    this.fileTracker.clear();
    this.symbols.clear();
    this.diagnostics.clear();

    try {
      await rm(this.dir, { recursive: true, force: true });
    } catch {
      // Ignore errors if directory doesn't exist
    }
  }

  /** Get a snapshot of the current cache state (useful for inspection/testing). */
  snapshot(): CacheSnapshot {
    return {
      trackedFiles: this.fileTracker.toJSON(),
      symbols: Object.fromEntries(this.symbols),
      diagnostics: Object.fromEntries(this.diagnostics),
    };
  }
}
