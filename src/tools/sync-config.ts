/**
 * Handler for the sync_config MCP tool.
 * Re-extracts LSP config from Neovim, updates the cache, and refreshes the
 * live router/manager so new language servers are available immediately.
 */

import { syncConfig } from "../config/resolver.js";
import { NeovimNotFoundError, ExtractionError } from "../config/neovim-extractor.js";
import type { ClaudeLspConfig } from "../config/types.js";

export interface SyncConfigResult {
  /** Whether the sync completed successfully. */
  success: boolean;
  /** Human-readable status message. */
  message: string;
  /** List of configured language servers after sync. */
  languages?: string[];
  /** Which config sources contributed to the resolved config. */
  sources?: string[];
}

/** Callback invoked after a successful sync to update live infrastructure. */
export type OnConfigSynced = (config: ClaudeLspConfig) => void;

/**
 * Handle a sync_config tool call.
 * Extracts fresh config from Neovim, caches it, resolves with user overrides,
 * and updates the live router/manager via the onSynced callback.
 */
export async function handleSyncConfig(
  projectRoot: string,
  onSynced?: OnConfigSynced,
): Promise<SyncConfigResult> {
  try {
    const resolved = await syncConfig(projectRoot);
    const languages = Object.keys(resolved.config.servers);

    // Update live infrastructure with the new config
    onSynced?.(resolved.config);

    return {
      success: true,
      message: languages.length > 0
        ? `Config synced. ${languages.length} language server(s) configured: ${languages.join(", ")}`
        : "Config synced. No language servers found in Neovim config.",
      languages,
      sources: resolved.sources,
    };
  } catch (err) {
    if (err instanceof NeovimNotFoundError) {
      return {
        success: false,
        message: `Neovim not found: ${err.message}`,
      };
    }
    if (err instanceof ExtractionError) {
      return {
        success: false,
        message: `Extraction failed: ${err.message}`,
      };
    }
    return {
      success: false,
      message: `Unexpected error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
