---
name: sync-config
description: |
  Re-extract LSP server configuration from Neovim and update the cached config.
  Use this after installing new language servers or changing Neovim LSP config.
version: 1.0.0
disable-model-invocation: true
context: fork
allowed-tools:
  - mcp__claude-lsp__sync_config
---

Sync LSP configuration from Neovim.

## Arguments

`$ARGUMENTS`

## Steps

1. Call `mcp__claude-lsp__sync_config`
2. Report the result:

   ## LSP Config Synced

   [Show the updated configuration or any errors]

## Important

- Do NOT use a sub-agent. Call the MCP tool directly in the main conversation.
- Be concise. No extra explanation needed beyond the result.
