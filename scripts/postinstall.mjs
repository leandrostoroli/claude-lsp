#!/usr/bin/env node

/**
 * Post-install script that registers claude-lsp as an MCP server
 * in the global Claude Code configuration (~/.claude/.mcp.json).
 *
 * - Adds the "claude-lsp" entry if it doesn't already exist
 * - Preserves all existing MCP server configurations
 * - Skips silently during CI (CI=true) or if --ignore-scripts is set
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const MCP_CONFIG_DIR = join(homedir(), ".claude");
const MCP_CONFIG_PATH = join(MCP_CONFIG_DIR, ".mcp.json");

const SERVER_ENTRY = {
  command: "claude-lsp",
};

async function main() {
  // Skip in CI environments
  if (process.env.CI) {
    return;
  }

  let config = { mcpServers: {} };

  try {
    const raw = await readFile(MCP_CONFIG_PATH, "utf-8");
    config = JSON.parse(raw);
    if (!config.mcpServers) {
      config.mcpServers = {};
    }
  } catch {
    // File doesn't exist or is invalid — start fresh
  }

  // Don't overwrite if already configured
  if (config.mcpServers["claude-lsp"]) {
    console.log("claude-lsp is already configured in", MCP_CONFIG_PATH);
    return;
  }

  config.mcpServers["claude-lsp"] = SERVER_ENTRY;

  await mkdir(MCP_CONFIG_DIR, { recursive: true });
  await writeFile(MCP_CONFIG_PATH, JSON.stringify(config, null, 2) + "\n");

  console.log("claude-lsp registered as MCP server in", MCP_CONFIG_PATH);
}

main().catch((err) => {
  // Non-fatal — don't break npm install if this fails
  console.warn("claude-lsp postinstall: could not configure MCP server:", err.message);
});
