/**
 * Shared types for the LSP client abstraction.
 * Tools program against these interfaces, not concrete implementations.
 */
import type {
  Diagnostic,
  Hover,
  Location,
  SymbolInformation,
  DocumentSymbol,
} from 'vscode-languageserver-protocol';

export interface LspClient {
  /**
   * Send a textDocument/definition request.
   * Returns definition locations, or null if no definition is found.
   */
  gotoDefinition(
    file: string,
    line: number,
    column: number,
  ): Promise<Location | Location[] | null>;

  /**
   * Send a textDocument/references request.
   * Returns reference locations, or an empty array if none found.
   */
  findReferences(
    file: string,
    line: number,
    column: number,
  ): Promise<Location[]>;

  /**
   * Send a textDocument/hover request.
   * Returns null if no hover info is available at the position.
   */
  hover(file: string, line: number, column: number): Promise<Hover | null>;

  /**
   * Send a workspace/symbol request.
   * Returns matching symbols across the workspace.
   */
  workspaceSymbol(query: string): Promise<SymbolInformation[]>;

  /**
   * Send a textDocument/documentSymbol request.
   * Returns the symbol outline for the given file.
   * May return DocumentSymbol[] (hierarchical) or SymbolInformation[] (flat).
   */
  documentSymbols(
    file: string,
  ): Promise<DocumentSymbol[] | SymbolInformation[]>;

  /**
   * Get cached diagnostics from the diagnostics store.
   * If file is provided, returns diagnostics for that file only.
   * If file is omitted, returns diagnostics for all files.
   * Diagnostics are collected from textDocument/publishDiagnostics notifications.
   */
  diagnostics(file?: string): Promise<Map<string, Diagnostic[]>>;
}

export interface LanguageRouter {
  /**
   * Resolve a language identifier to an LSP client.
   * Throws if no server is configured for the language.
   */
  getClient(language: string): Promise<LspClient>;
}
