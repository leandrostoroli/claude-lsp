/**
 * Diagnostics store — collects and queries LSP publishDiagnostics notifications.
 *
 * Each LSP client stores diagnostics keyed by file URI. The store provides
 * query methods for the diagnostics tool handler to retrieve diagnostics
 * by file or across all tracked files.
 */

import type { Diagnostic } from 'vscode-languageserver-protocol';

export class DiagnosticsStore {
  private store = new Map<string, Diagnostic[]>();

  /** Update diagnostics for a URI (replaces previous diagnostics). */
  set(uri: string, diagnostics: Diagnostic[]): void {
    if (diagnostics.length === 0) {
      this.store.delete(uri);
    } else {
      this.store.set(uri, diagnostics);
    }
  }

  /** Get diagnostics for a specific URI, or undefined if none. */
  get(uri: string): Diagnostic[] | undefined {
    return this.store.get(uri);
  }

  /** Get all diagnostics as a Map<uri, diagnostics>. */
  getAll(): Map<string, Diagnostic[]> {
    return new Map(this.store);
  }

  /** Check if any diagnostics exist for a URI. */
  has(uri: string): boolean {
    return this.store.has(uri);
  }

  /** Remove diagnostics for a URI. */
  delete(uri: string): boolean {
    return this.store.delete(uri);
  }

  /** Clear all stored diagnostics. */
  clear(): void {
    this.store.clear();
  }

  /** Get the number of files with diagnostics. */
  get fileCount(): number {
    return this.store.size;
  }

  /** Get the total number of diagnostics across all files. */
  get totalCount(): number {
    let count = 0;
    for (const diags of this.store.values()) {
      count += diags.length;
    }
    return count;
  }
}
