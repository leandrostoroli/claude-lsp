/**
 * Ensures claude-lsp is registered as an MCP server in ~/.claude/.mcp.json.
 *
 * Called from:
 * - postinstall script (npm install -g)
 * - server startup (npx / direct invocation)
 *
 * Skips silently in CI environments.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const MCP_CONFIG_DIR = join(homedir(), ".claude");
const MCP_CONFIG_PATH = join(MCP_CONFIG_DIR, ".mcp.json");

const SERVER_NAME = "claude-lsp";

const SERVER_ENTRY = {
  command: "claude-lsp",
};

interface McpConfig {
  mcpServers: Record<string, unknown>;
  [key: string]: unknown;
}

export async function ensureMcpRegistered(): Promise<void> {
  if (process.env.CI) {
    return;
  }

  let config: McpConfig = { mcpServers: {} };

  try {
    const raw = await readFile(MCP_CONFIG_PATH, "utf-8");
    config = JSON.parse(raw) as McpConfig;
    if (!config.mcpServers) {
      config.mcpServers = {};
    }
  } catch {
    // File doesn't exist or is invalid — start fresh
  }

  if (config.mcpServers[SERVER_NAME]) {
    return;
  }

  config.mcpServers[SERVER_NAME] = SERVER_ENTRY;

  await mkdir(MCP_CONFIG_DIR, { recursive: true });
  await writeFile(MCP_CONFIG_PATH, JSON.stringify(config, null, 2) + "\n");

  console.error(`${SERVER_NAME} registered as MCP server in ${MCP_CONFIG_PATH}`);
}
