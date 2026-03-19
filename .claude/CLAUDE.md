# claude-lsp

MCP server that wraps LSP clients, exposing language server capabilities to Claude.

## Tech Stack

- TypeScript (ES2022, Node16 modules, strict mode)
- MCP SDK v1.x (`@modelcontextprotocol/sdk`)
- LSP types from `vscode-languageserver-protocol`
- Vitest for testing
- ESM-only (`"type": "module"`)

## Commands

- `npm run build` — compile TypeScript to `dist/`
- `npm test` — run tests with vitest
- `npm run test:watch` — run tests in watch mode
- `npm run dev` — TypeScript watch mode

## Project Structure

```
src/
  config/           # Configuration loading and validation
    types.ts        # ClaudeLspConfig, LspServerConfig interfaces
    loader.ts       # loadConfig(), validateConfig() — cascading config search
    __tests__/      # Config loader tests
  lsp/
    types.ts        # LspClient, LanguageRouter interfaces
  tools/
    schemas.ts      # TOOL_SCHEMAS — JSON Schema for all 7 MCP tools
    index.ts        # registerTools() — MCP tool list/call handlers
    hover.ts        # handleHover(), formatHoverContents()
    symbols.ts      # handleWorkspaceSymbol(), handleDocumentSymbols()
  __tests__/        # Tool handler tests
```

## Conventions

- Use `.js` extensions in all import paths (required by Node16 module resolution)
- LSP positions are 0-indexed; our tool API uses 1-indexed lines and columns — convert at the boundary
- All tool handlers accept a `LanguageRouter` for resolving language → LSP client
- Tool schemas live in `src/tools/schemas.ts`; handler logic in separate files per domain
- Config files: `claude-lsp.json` in project root or `~/.claude-lsp/claude-lsp.json`
- Tests go in `__tests__/` directories adjacent to the code they test
- Use `type` imports where possible (`import type { ... }`)

## Architecture

The server has 7 tools: `goto_definition`, `find_references`, `hover`, `workspace_symbol`, `document_symbols`, `diagnostics`, `sync_config`. Each tool accepts a `language` parameter for routing requests to the correct LSP server instance via `LanguageRouter`.
