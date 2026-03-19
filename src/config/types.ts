/**
 * Configuration types for claude-lsp.
 *
 * The claude-lsp.json file defines LSP server configurations keyed by language.
 * It can be placed in the project root or ~/.claude-lsp/ for global config.
 * This is the same format produced by Neovim config extraction.
 */

/** Configuration for a single LSP server. */
export interface LspServerConfig {
  /** Command to start the language server (e.g., "typescript-language-server"). */
  command: string;

  /** Arguments passed to the command (e.g., ["--stdio"]). */
  args?: string[];

  /** File types this server handles (e.g., ["typescript", "typescriptreact"]). */
  filetypes?: string[];

  /** Patterns to detect the project root (e.g., ["tsconfig.json", "package.json"]). */
  rootPatterns?: string[];

  /** LSP initialization options passed to the server. */
  initializationOptions?: Record<string, unknown>;

  /** Environment variables to set when spawning the server process. */
  env?: Record<string, string>;
}

/** Top-level claude-lsp.json configuration. */
export interface ClaudeLspConfig {
  /** LSP server configurations keyed by language identifier (e.g., "typescript", "python"). */
  servers: Record<string, LspServerConfig>;

  /** Language aliases mapping short names to canonical language identifiers. */
  aliases?: Record<string, string>;
}
