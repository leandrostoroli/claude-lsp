#!/usr/bin/env node

/**
 * Post-install script that registers claude-lsp as an MCP server
 * in the global Claude Code configuration (~/.claude/.mcp.json).
 *
 * This is a thin wrapper around the compiled setup module.
 * The same logic also runs at server startup (for npx usage).
 */

import { ensureMcpRegistered } from "../dist/setup.js";

ensureMcpRegistered().catch((err) => {
  // Non-fatal — don't break npm install if this fails
  console.warn("claude-lsp postinstall: could not configure MCP server:", err.message);
});
