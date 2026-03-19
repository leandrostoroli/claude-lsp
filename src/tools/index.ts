/**
 * Tool registration — wires MCP tool list and call handlers to the server.
 */

import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { LanguageRouter } from "../lsp/types.js";
import { TOOL_SCHEMAS } from "./schemas.js";
import { handleDefinition } from "./definition.js";
import { handleReferences } from "./references.js";
import { handleHover } from "./hover.js";
import { handleWorkspaceSymbol, handleDocumentSymbols } from "./symbols.js";
import { handleDiagnostics } from "./diagnostics.js";
import type { SeverityFilter } from "./diagnostics.js";
import { handleSyncConfig } from "./sync-config.js";
import type { OnConfigSynced } from "./sync-config.js";

function requireRouter(toolName: string, router?: LanguageRouter): LanguageRouter {
  if (!router) {
    throw new Error(`${toolName}: no language router configured`);
  }
  return router;
}

/** Check if a router supports live config updates. */
function getConfigUpdater(router?: LanguageRouter): OnConfigSynced | undefined {
  if (router && "updateConfig" in router && typeof router.updateConfig === "function") {
    return (config) => (router as { updateConfig: OnConfigSynced }).updateConfig(config);
  }
  return undefined;
}

export function registerTools(server: Server, router?: LanguageRouter, projectRoot?: string): void {
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: TOOL_SCHEMAS.map((schema) => ({
        name: schema.name,
        description: schema.description,
        inputSchema: schema.inputSchema,
      })),
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    const schema = TOOL_SCHEMAS.find((t) => t.name === name);
    if (!schema) {
      return {
        isError: true,
        content: [{ type: "text" as const, text: `Unknown tool: ${name}` }],
      };
    }

    return handleToolCall(name, args, router, projectRoot);
  });
}

async function handleToolCall(
  name: string,
  args: Record<string, unknown> | undefined,
  router?: LanguageRouter,
  projectRoot?: string,
): Promise<{ isError?: boolean; content: Array<{ type: "text"; text: string }> }> {
  const a = args ?? {};

  switch (name) {
    case "goto_definition": {
      const r = requireRouter(name, router);
      const result = await handleDefinition(
        {
          language: a.language as string,
          file: a.file as string,
          line: a.line as number,
          column: a.column as number,
        },
        r,
      );
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }

    case "find_references": {
      const r = requireRouter(name, router);
      const result = await handleReferences(
        {
          language: a.language as string,
          file: a.file as string,
          line: a.line as number,
          column: a.column as number,
        },
        r,
      );
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }

    case "hover": {
      const r = requireRouter(name, router);
      const result = await handleHover(
        {
          language: a.language as string,
          file: a.file as string,
          line: a.line as number,
          column: a.column as number,
        },
        r,
      );
      if (!result) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No hover information available at this position.",
            },
          ],
        };
      }
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }

    case "workspace_symbol": {
      const r = requireRouter(name, router);
      const result = await handleWorkspaceSymbol(
        {
          language: a.language as string,
          query: a.query as string,
        },
        r,
      );
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }

    case "document_symbols": {
      const r = requireRouter(name, router);
      const result = await handleDocumentSymbols(
        {
          language: a.language as string,
          file: a.file as string,
        },
        r,
      );
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }

    case "diagnostics": {
      const r = requireRouter(name, router);
      const result = await handleDiagnostics(
        {
          language: a.language as string,
          file: a.file as string | undefined,
          severity: a.severity as SeverityFilter | undefined,
        },
        r,
      );
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }

    case "sync_config": {
      const result = await handleSyncConfig(
        projectRoot ?? process.cwd(),
        getConfigUpdater(router),
      );
      return {
        isError: !result.success ? true : undefined,
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }

    default:
      return {
        isError: true,
        content: [{ type: "text" as const, text: `Unknown tool: ${name}` }],
      };
  }
}
