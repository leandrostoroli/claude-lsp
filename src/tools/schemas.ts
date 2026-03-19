/**
 * JSON Schema definitions for all 7 MCP tools.
 * Each tool that operates on a language server accepts a `language` parameter for routing.
 */

export interface ToolSchema {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
  };
}

export const TOOL_SCHEMAS: ToolSchema[] = [
  {
    name: "goto_definition",
    description:
      "Jump to the definition of a symbol at a given file position. Returns the file path, line number, and a preview of the definition.",
    inputSchema: {
      type: "object",
      properties: {
        language: {
          type: "string",
          description:
            'Language identifier for routing to the correct LSP server (e.g., "typescript", "python", "rust")',
        },
        file: {
          type: "string",
          description: "Absolute path to the file containing the symbol",
        },
        line: {
          type: "number",
          description: "Line number (1-indexed)",
        },
        column: {
          type: "number",
          description: "Column number (1-indexed)",
        },
      },
      required: ["language", "file", "line", "column"],
    },
  },
  {
    name: "find_references",
    description:
      "Find all references to a symbol at a given file position. Returns a list of locations where the symbol is used.",
    inputSchema: {
      type: "object",
      properties: {
        language: {
          type: "string",
          description:
            'Language identifier for routing to the correct LSP server (e.g., "typescript", "python", "rust")',
        },
        file: {
          type: "string",
          description: "Absolute path to the file containing the symbol",
        },
        line: {
          type: "number",
          description: "Line number (1-indexed)",
        },
        column: {
          type: "number",
          description: "Column number (1-indexed)",
        },
      },
      required: ["language", "file", "line", "column"],
    },
  },
  {
    name: "hover",
    description:
      "Get type information and documentation for a symbol at a given file position. Returns markdown-formatted hover content.",
    inputSchema: {
      type: "object",
      properties: {
        language: {
          type: "string",
          description:
            'Language identifier for routing to the correct LSP server (e.g., "typescript", "python", "rust")',
        },
        file: {
          type: "string",
          description: "Absolute path to the file containing the symbol",
        },
        line: {
          type: "number",
          description: "Line number (1-indexed)",
        },
        column: {
          type: "number",
          description: "Column number (1-indexed)",
        },
      },
      required: ["language", "file", "line", "column"],
    },
  },
  {
    name: "workspace_symbol",
    description:
      "Search for symbols across the entire workspace/project. Returns matching symbols with their kind, file, and location.",
    inputSchema: {
      type: "object",
      properties: {
        language: {
          type: "string",
          description:
            'Language identifier for routing to the correct LSP server (e.g., "typescript", "python", "rust")',
        },
        query: {
          type: "string",
          description: "Search query to match against symbol names",
        },
      },
      required: ["language", "query"],
    },
  },
  {
    name: "document_symbols",
    description:
      "Get the outline of a file — functions, classes, interfaces, variables, etc. Returns a structured symbol tree with ranges.",
    inputSchema: {
      type: "object",
      properties: {
        language: {
          type: "string",
          description:
            'Language identifier for routing to the correct LSP server (e.g., "typescript", "python", "rust")',
        },
        file: {
          type: "string",
          description: "Absolute path to the file to outline",
        },
      },
      required: ["language", "file"],
    },
  },
  {
    name: "diagnostics",
    description:
      "Get current diagnostics (errors, warnings) for a file or the entire project. Returns a list of diagnostic entries with severity, message, line range, and source. Supports filtering by severity level.",
    inputSchema: {
      type: "object",
      properties: {
        language: {
          type: "string",
          description:
            'Language identifier for routing to the correct LSP server (e.g., "typescript", "python", "rust")',
        },
        file: {
          type: "string",
          description:
            "Absolute path to a specific file. If omitted, returns diagnostics for all files.",
        },
        severity: {
          type: "string",
          enum: ["error", "warning", "info", "hint"],
          description:
            'Filter diagnostics by minimum severity level. Only diagnostics at this level or more severe are returned. Severity order: error > warning > info > hint. If omitted, returns all diagnostics.',
        },
      },
      required: ["language"],
    },
  },
  {
    name: "sync_config",
    description:
      "Re-extract LSP server configuration from Neovim and update the cached config. Use this after installing new language servers or changing Neovim LSP config.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
];

/** Look up a tool schema by name */
export function getToolSchema(name: string): ToolSchema | undefined {
  return TOOL_SCHEMAS.find((t) => t.name === name);
}
