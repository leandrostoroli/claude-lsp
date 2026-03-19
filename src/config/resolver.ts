/**
 * Config resolver — merges configuration from multiple sources.
 *
 * Priority order (highest wins):
 *   1. User overrides (claude-lsp.json in project root or ~/.claude-lsp/)
 *   2. Neovim-extracted config (cached at ~/.claude-lsp/config.json)
 *   3. Built-in defaults (empty)
 */

import type { ClaudeLspConfig, LspServerConfig } from "./types.js";
import { loadConfig } from "./loader.js";
import { readCachedConfig, writeCachedConfig } from "./cache.js";
import { extractNeovimLspConfig } from "./neovim-extractor.js";
import type { ExtractorOptions } from "./neovim-extractor.js";

/** Result of config resolution, including provenance info. */
export interface ResolvedConfig {
  /** The final merged configuration. */
  config: ClaudeLspConfig;
  /** Which sources contributed to the resolved config. */
  sources: ConfigSource[];
}

export type ConfigSource = "defaults" | "neovim-extracted" | "user-override";

/** Default empty config used as the base layer. */
function defaultConfig(): ClaudeLspConfig {
  return { servers: {} };
}

/**
 * Deep-merge two LspServerConfig objects.
 * Properties from `override` replace those in `base`.
 * Arrays and primitives are replaced, not merged.
 */
function mergeServerConfig(base: LspServerConfig, override: LspServerConfig): LspServerConfig {
  return { ...base, ...override };
}

/**
 * Merge two ClaudeLspConfig objects.
 * Server configs are merged per-language (override fields replace base fields).
 * New languages from the override are added.
 * Aliases from override replace/extend base aliases.
 */
export function mergeConfigs(base: ClaudeLspConfig, override: ClaudeLspConfig): ClaudeLspConfig {
  const servers: Record<string, LspServerConfig> = { ...base.servers };

  for (const [lang, serverConfig] of Object.entries(override.servers)) {
    if (servers[lang]) {
      servers[lang] = mergeServerConfig(servers[lang], serverConfig);
    } else {
      servers[lang] = serverConfig;
    }
  }

  let aliases: Record<string, string> | undefined;
  if (base.aliases || override.aliases) {
    aliases = { ...base.aliases, ...override.aliases };
  }

  return { servers, aliases };
}

/**
 * Resolve the final config by merging all layers.
 *
 * 1. Start with defaults (empty)
 * 2. Merge cached Neovim-extracted config (if available)
 * 3. Merge user override from claude-lsp.json (if found)
 */
export async function resolveConfig(projectRoot: string): Promise<ResolvedConfig> {
  const sources: ConfigSource[] = ["defaults"];
  let config = defaultConfig();

  // Layer 2: Neovim-extracted (from cache)
  const cached = await readCachedConfig();
  if (cached) {
    config = mergeConfigs(config, cached.config);
    sources.push("neovim-extracted");
  }

  // Layer 3: User overrides
  const userConfig = await loadConfig(projectRoot);
  if (userConfig) {
    config = mergeConfigs(config, userConfig.config);
    sources.push("user-override");
  }

  return { config, sources };
}

/**
 * Re-extract config from Neovim, update the cache, and resolve again.
 * Returns the freshly resolved config.
 */
export async function syncConfig(
  projectRoot: string,
  extractorOptions?: ExtractorOptions,
): Promise<ResolvedConfig> {
  const extracted = await extractNeovimLspConfig(extractorOptions);
  await writeCachedConfig(extracted);
  return resolveConfig(projectRoot);
}
