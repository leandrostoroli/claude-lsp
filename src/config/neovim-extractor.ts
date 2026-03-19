import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import type { ClaudeLspConfig } from "./types.js";
import { validateConfig } from "./loader.js";

/** Error thrown when Neovim is not installed or not found in PATH. */
export class NeovimNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NeovimNotFoundError";
  }
}

/** Error thrown when the Lua extraction script fails. */
export class ExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExtractionError";
  }
}

/** Options for the Neovim extractor. */
export interface ExtractorOptions {
  /** Timeout in milliseconds for the Neovim process. Default: 30000. */
  timeout?: number;
  /** Path to the nvim binary. Default: "nvim" (resolved from PATH). */
  nvimPath?: string;
}

const DEFAULT_TIMEOUT = 30_000;

/** Resolve the path to the Lua extraction script bundled with this package. */
function getLuaScriptPath(): string {
  const thisFile = fileURLToPath(import.meta.url);
  const configDir = dirname(thisFile);
  return join(configDir, "extract-lsp.lua");
}

/** Check whether a command exists in PATH or at the given path. */
async function findNvim(nvimPath: string): Promise<string> {
  // If an absolute path is given, check it directly
  if (nvimPath.startsWith("/")) {
    try {
      await access(nvimPath, constants.X_OK);
      return nvimPath;
    } catch {
      throw new NeovimNotFoundError(`Neovim not found at ${nvimPath}`);
    }
  }

  // For a bare command name, use `which` to find it
  return new Promise<string>((resolve, reject) => {
    execFile("which", [nvimPath], (error, stdout) => {
      if (error) {
        reject(new NeovimNotFoundError(
          `Neovim ('${nvimPath}') not found in PATH. Install Neovim to use config extraction.`
        ));
      } else {
        resolve(stdout.trim());
      }
    });
  });
}

/** Run a command and capture stdout/stderr. */
function runProcess(
  command: string,
  args: string[],
  timeout: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        if (error.killed || error.code === "ETIMEDOUT") {
          reject(new ExtractionError(
            `Neovim process timed out after ${timeout}ms. Your Neovim config may be slow to load.`
          ));
        } else {
          reject(new ExtractionError(
            `Neovim process failed (exit code ${error.code}): ${stderr || error.message}`
          ));
        }
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

/**
 * Extract LSP server configurations from Neovim by running a headless
 * instance that queries lspconfig.
 *
 * Returns a validated ClaudeLspConfig with discovered servers.
 * Throws NeovimNotFoundError if nvim is not installed.
 * Throws ExtractionError if the extraction process fails.
 */
export async function extractNeovimLspConfig(
  options: ExtractorOptions = {},
): Promise<ClaudeLspConfig> {
  const { timeout = DEFAULT_TIMEOUT, nvimPath = "nvim" } = options;

  const resolvedNvim = await findNvim(nvimPath);
  const luaScript = getLuaScriptPath();

  // Run with user config (no --clean) since we need lspconfig to be loaded
  const args = [
    "--headless",
    "-l", luaScript,
  ];

  let result: { stdout: string; stderr: string };
  try {
    result = await runProcess(resolvedNvim, args, timeout);
  } catch (err) {
    // If running with user config fails, provide a clear error
    if (err instanceof ExtractionError) {
      throw err;
    }
    throw new ExtractionError(
      `Failed to run Neovim extraction: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const stdout = result.stdout.trim();
  if (!stdout) {
    throw new ExtractionError(
      "Neovim produced no output. Ensure lspconfig is installed and configured."
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new ExtractionError(
      `Failed to parse Neovim output as JSON. Output: ${stdout.slice(0, 200)}`
    );
  }

  const obj = parsed as Record<string, unknown>;

  // Check if the Lua script reported an error
  if (obj.error) {
    throw new ExtractionError(
      `Neovim extraction error: ${String(obj.error)}`
    );
  }

  // Validate through the standard config validation
  return validateConfig(parsed);
}
