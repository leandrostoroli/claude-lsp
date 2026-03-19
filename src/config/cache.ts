/**
 * Config cache — persists extracted config to ~/.claude-lsp/config.json
 * so that Neovim extraction doesn't need to run on every startup.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import type { ClaudeLspConfig } from "./types.js";
import { validateConfig } from "./loader.js";

/** Metadata stored alongside the cached config. */
export interface CachedConfig {
  /** ISO timestamp of when the config was cached. */
  cachedAt: string;
  /** The cached LSP configuration. */
  config: ClaudeLspConfig;
}

/** Return the path to the cache directory: ~/.claude-lsp/ */
export function getCacheDir(): string {
  return join(homedir(), ".claude-lsp");
}

/** Return the path to the cached config file: ~/.claude-lsp/config.json */
export function getCachePath(): string {
  return join(getCacheDir(), "config.json");
}

/**
 * Read the cached config from ~/.claude-lsp/config.json.
 * Returns null if no cache exists or the cache is unreadable.
 */
export async function readCachedConfig(): Promise<CachedConfig | null> {
  try {
    const content = await readFile(getCachePath(), "utf-8");
    const data = JSON.parse(content) as Record<string, unknown>;

    if (typeof data.cachedAt !== "string" || !data.config) {
      return null;
    }

    // Validate the config portion to ensure it's still valid
    const config = validateConfig(data.config);

    return {
      cachedAt: data.cachedAt,
      config,
    };
  } catch {
    return null;
  }
}

/**
 * Write config to the cache at ~/.claude-lsp/config.json.
 * Creates the ~/.claude-lsp/ directory if it doesn't exist.
 */
export async function writeCachedConfig(config: ClaudeLspConfig): Promise<void> {
  const cacheDir = getCacheDir();
  await mkdir(cacheDir, { recursive: true });

  const cached: CachedConfig = {
    cachedAt: new Date().toISOString(),
    config,
  };

  await writeFile(getCachePath(), JSON.stringify(cached, null, 2), "utf-8");
}
