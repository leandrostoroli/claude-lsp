/**
 * Language router — resolves language identifiers to LSP clients.
 *
 * Handles alias resolution (e.g., "ts" → "typescript", "py" → "python")
 * and provides clear error messages when no server is configured.
 */

import type { LspClient, LanguageRouter } from './types.js';
import type { LspClientManager } from './client-manager.js';
import type { ClaudeLspConfig } from '../config/types.js';

/**
 * Default language aliases covering common short names and variations.
 * Config-level aliases override these when both define the same key.
 */
const DEFAULT_ALIASES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescriptreact',
  js: 'javascript',
  jsx: 'javascriptreact',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  yml: 'yaml',
  sh: 'shellscript',
  bash: 'shellscript',
  zsh: 'shellscript',
  md: 'markdown',
  cs: 'csharp',
  cpp: 'c_cpp',
  'c++': 'c_cpp',
  kt: 'kotlin',
};

export class LanguageRouterImpl implements LanguageRouter {
  private manager: LspClientManager;
  private aliases: Record<string, string>;
  private configuredLanguages: string[];

  constructor(manager: LspClientManager, config: ClaudeLspConfig) {
    this.manager = manager;
    this.aliases = { ...DEFAULT_ALIASES, ...config.aliases };
    this.configuredLanguages = Object.keys(config.servers);
  }

  /**
   * Resolve a language identifier to an LSP client.
   * Applies alias resolution before looking up the server.
   * Throws with a clear message if no server is configured.
   */
  async getClient(language: string): Promise<LspClient> {
    const normalized = language.toLowerCase().trim();
    if (!normalized) {
      throw new Error(
        'Language identifier cannot be empty. ' +
        `Configured languages: ${this.formatAvailable()}`,
      );
    }

    const canonical = this.resolveAlias(normalized);

    try {
      return await this.manager.getClient(canonical);
    } catch (error) {
      // Re-throw with a more helpful message that includes alias info
      const aliasNote = canonical !== normalized
        ? ` (resolved from alias '${normalized}')`
        : '';
      throw new Error(
        `No LSP server configured for language '${canonical}'${aliasNote}. ` +
        `Configured languages: ${this.formatAvailable()}`,
      );
    }
  }

  /**
   * Resolve a language string through aliases.
   * Returns the canonical language identifier.
   */
  resolveAlias(language: string): string {
    return this.aliases[language] ?? language;
  }

  /** Get the list of configured language identifiers. */
  getConfiguredLanguages(): string[] {
    return [...this.configuredLanguages];
  }

  /** Get the full alias map (default + config overrides). */
  getAliases(): Record<string, string> {
    return { ...this.aliases };
  }

  /** Check if a language (or alias) maps to a configured server. */
  isLanguageSupported(language: string): boolean {
    const canonical = this.resolveAlias(language.toLowerCase().trim());
    return this.configuredLanguages.includes(canonical);
  }

  /** Update configuration (e.g., after sync_config). */
  updateConfig(config: ClaudeLspConfig): void {
    this.aliases = { ...DEFAULT_ALIASES, ...config.aliases };
    this.configuredLanguages = Object.keys(config.servers);
    this.manager.updateConfig(config);
  }

  /** Format available languages for error messages. */
  private formatAvailable(): string {
    if (this.configuredLanguages.length === 0) return 'none';
    return this.configuredLanguages.join(', ');
  }
}

/**
 * Create a LanguageRouter backed by an LspClientManager.
 * Handles alias resolution and provides clear error messages.
 */
export function createRouter(manager: LspClientManager, config: ClaudeLspConfig): LanguageRouter {
  return new LanguageRouterImpl(manager, config);
}
