import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import type { ClaudeLspConfig, LspServerConfig } from "./types.js";

/** Locations searched for claude-lsp.json, in priority order. */
function configPaths(projectRoot: string): string[] {
  return [
    join(projectRoot, "claude-lsp.json"),
    join(homedir(), ".claude-lsp", "claude-lsp.json"),
  ];
}

/** Read and parse a JSON file, returning null if it doesn't exist. */
async function readJsonFile(path: string): Promise<unknown | null> {
  try {
    const content = await readFile(path, "utf-8");
    return JSON.parse(content);
  } catch (err: unknown) {
    if (err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw new Error(`Failed to parse ${path}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Validate that a parsed object conforms to ClaudeLspConfig shape. */
export function validateConfig(data: unknown): ClaudeLspConfig {
  if (typeof data !== "object" || data === null) {
    throw new Error("Config must be a JSON object");
  }

  const obj = data as Record<string, unknown>;

  if (!obj.servers || typeof obj.servers !== "object") {
    throw new Error("Config must have a 'servers' object");
  }

  const servers: Record<string, LspServerConfig> = {};
  for (const [lang, raw] of Object.entries(obj.servers as Record<string, unknown>)) {
    servers[lang] = validateServerConfig(lang, raw);
  }

  let aliases: Record<string, string> | undefined;
  if (obj.aliases !== undefined) {
    if (typeof obj.aliases !== "object" || obj.aliases === null) {
      throw new Error("'aliases' must be an object");
    }
    aliases = {};
    for (const [alias, target] of Object.entries(obj.aliases as Record<string, unknown>)) {
      if (typeof target !== "string") {
        throw new Error(`Alias '${alias}' must map to a string language identifier`);
      }
      aliases[alias] = target;
    }
  }

  return { servers, aliases };
}

function validateServerConfig(language: string, raw: unknown): LspServerConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error(`Server config for '${language}' must be an object`);
  }

  const obj = raw as Record<string, unknown>;

  if (typeof obj.command !== "string" || obj.command.length === 0) {
    throw new Error(`Server config for '${language}' must have a non-empty 'command' string`);
  }

  const config: LspServerConfig = { command: obj.command };

  if (obj.args !== undefined) {
    if (!Array.isArray(obj.args) || !obj.args.every((a: unknown) => typeof a === "string")) {
      throw new Error(`Server config for '${language}': 'args' must be an array of strings`);
    }
    config.args = obj.args as string[];
  }

  if (obj.filetypes !== undefined) {
    if (!Array.isArray(obj.filetypes) || !obj.filetypes.every((f: unknown) => typeof f === "string")) {
      throw new Error(`Server config for '${language}': 'filetypes' must be an array of strings`);
    }
    config.filetypes = obj.filetypes as string[];
  }

  if (obj.rootPatterns !== undefined) {
    if (!Array.isArray(obj.rootPatterns) || !obj.rootPatterns.every((r: unknown) => typeof r === "string")) {
      throw new Error(`Server config for '${language}': 'rootPatterns' must be an array of strings`);
    }
    config.rootPatterns = obj.rootPatterns as string[];
  }

  if (obj.initializationOptions !== undefined) {
    if (typeof obj.initializationOptions !== "object" || obj.initializationOptions === null) {
      throw new Error(`Server config for '${language}': 'initializationOptions' must be an object`);
    }
    config.initializationOptions = obj.initializationOptions as Record<string, unknown>;
  }

  if (obj.env !== undefined) {
    if (typeof obj.env !== "object" || obj.env === null) {
      throw new Error(`Server config for '${language}': 'env' must be an object`);
    }
    for (const [key, val] of Object.entries(obj.env as Record<string, unknown>)) {
      if (typeof val !== "string") {
        throw new Error(`Server config for '${language}': env['${key}'] must be a string`);
      }
    }
    config.env = obj.env as Record<string, string>;
  }

  return config;
}

/**
 * Load claude-lsp.json configuration.
 *
 * Searches project root first, then ~/.claude-lsp/.
 * Returns null if no config file is found.
 */
export async function loadConfig(projectRoot: string): Promise<{ config: ClaudeLspConfig; path: string } | null> {
  for (const path of configPaths(projectRoot)) {
    const data = await readJsonFile(path);
    if (data !== null) {
      return { config: validateConfig(data), path };
    }
  }
  return null;
}
