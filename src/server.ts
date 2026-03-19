/**
 * MCP server setup — creates the Server instance with tool capabilities,
 * loads configuration, and wires up the LSP client manager and language router.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { registerTools } from "./tools/index.js";
import { resolveConfig } from "./config/resolver.js";
import { LspClientManager } from "./lsp/client-manager.js";
import { createRouter } from "./lsp/router.js";

export async function createServer(projectRoot?: string): Promise<Server> {
  const root = projectRoot ?? process.cwd();

  const server = new Server(
    {
      name: "claude-lsp",
      version: "0.1.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  // Load config and set up LSP infrastructure
  const { config } = await resolveConfig(root);
  const manager = new LspClientManager(config, root);
  manager.registerShutdownHandlers();
  const router = createRouter(manager, config);

  registerTools(server, router, root);

  return server;
}
