# claude-lsp

MCP server that wraps LSP clients, exposing language server capabilities to Claude Code.

Claude gains real-time access to **go-to-definition**, **find-references**, **hover types**, **diagnostics**, and **symbol search** -- the same IDE features developers rely on -- via any LSP-compatible language server.

## Tools

| Tool | Description |
|------|-------------|
| `goto_definition` | Jump to a symbol's definition |
| `find_references` | Find all usages of a symbol |
| `hover` | Get type info and documentation |
| `workspace_symbol` | Search symbols across the project |
| `document_symbols` | Get a file's outline (functions, classes, etc.) |
| `diagnostics` | Get errors/warnings for a file or project |
| `sync_config` | Re-extract LSP config from Neovim |

## Install

```bash
npm install -g claude-lsp
```

The postinstall script automatically registers `claude-lsp` as an MCP server in `~/.claude/.mcp.json`.

### Manual setup

Add to your project's `.mcp.json` or `~/.claude/.mcp.json`:

```json
{
  "mcpServers": {
    "claude-lsp": {
      "command": "claude-lsp"
    }
  }
}
```

## Configuration

Create a `claude-lsp.json` in your project root (or `~/.claude-lsp/claude-lsp.json` globally):

```json
{
  "$schema": "https://raw.githubusercontent.com/leandrostoroli/claude-lsp/main/claude-lsp.schema.json",
  "servers": {
    "typescript": {
      "command": "typescript-language-server",
      "args": ["--stdio"],
      "filetypes": ["typescript", "typescriptreact", "javascript", "javascriptreact"],
      "rootPatterns": ["tsconfig.json", "package.json"]
    },
    "python": {
      "command": "pyright-langserver",
      "args": ["--stdio"],
      "filetypes": ["python"],
      "rootPatterns": ["pyproject.toml", "setup.py"]
    }
  },
  "aliases": {
    "ts": "typescript",
    "js": "typescript",
    "py": "python"
  }
}
```

### Neovim auto-extraction

If you use Neovim with LSP servers configured, `claude-lsp` can extract your existing configuration automatically via the `sync_config` tool. No manual config file needed.

### Server config options

| Field | Required | Description |
|-------|----------|-------------|
| `command` | Yes | Command to start the language server |
| `args` | No | Arguments passed to the command |
| `filetypes` | No | File types this server handles |
| `rootPatterns` | No | Files that identify the project root |
| `initializationOptions` | No | LSP initialization options |
| `env` | No | Environment variables for the server process |

## Development

```bash
npm install
npm run build        # compile TypeScript
npm test             # run tests
npm run dev          # TypeScript watch mode
npm run test:watch   # vitest watch mode
```

## Requirements

- Node.js >= 18
- Language servers installed separately (e.g. `npm install -g typescript-language-server typescript`)

## License

MIT
