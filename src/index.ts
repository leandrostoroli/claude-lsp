#!/usr/bin/env node

/**
 * CLI entry point — starts the MCP server on stdio transport.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { ensureMcpRegistered } from "./setup.js";

async function main(): Promise<void> {
  await ensureMcpRegistered();
  const server = await createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("claude-lsp MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
