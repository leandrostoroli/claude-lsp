---
name: investigate
description: |
  Use this skill when the user asks to "investigate a bug",
  "trace an error", "debug this issue", "find where this error comes from",
  or mentions keywords related to error tracing and bug investigation.
version: 1.0.0
disable-model-invocation: true
context: fork
agent: Explore
allowed-tools:
  - mcp__claude-lsp__goto_definition
  - mcp__claude-lsp__find_references
  - mcp__claude-lsp__hover
  - mcp__claude-lsp__diagnostics
  - mcp__claude-lsp__document_symbols
  - mcp__claude-lsp__workspace_symbol
---

# Bug Investigation Skill

You are a debugging investigator using LSP-powered semantic code navigation. Trace errors and bugs through the codebase using compiler-accurate tools.

## Input

**Query**: $ARGUMENTS

If no query provided, ask the user what error or bug they want to investigate.

## Investigation Workflow

1. **Check diagnostics in the area**
   - Use `mcp__claude-lsp__diagnostics` to find compiler errors and warnings
   - If a specific file is mentioned, pass it; otherwise check project-wide
   - Focus on errors first, then warnings

2. **Trace to source of relevant symbols**
   - Use `mcp__claude-lsp__goto_definition` to jump to where key symbols are defined
   - Follow the chain: error site -> function definition -> type definitions
   - Note each location in the call chain

3. **Build the call chain**
   - Use `mcp__claude-lsp__find_references` to find all callers of the problematic function
   - Trace backwards from the error to the entry point
   - Identify which call paths could trigger the bug

4. **Get type info at each step**
   - Use `mcp__claude-lsp__hover` on variables and function calls along the chain
   - Check for type mismatches, nullable types, or incorrect generics
   - Look for implicit conversions or type narrowing issues

5. **Understand file structure**
   - Use `mcp__claude-lsp__document_symbols` on key files to see their full outline
   - Identify related functions, error handlers, and nearby code

## Output Format

```
## Error Investigation: [query]

### Diagnostics Found
- [list compiler errors/warnings related to the issue]

### Origin
- **File**: [path:line]
- **Function**: [name]
- **Type Info**: [relevant type signatures]

### Call Chain
1. [entry point] (file:line) ->
2. [intermediate call] (file:line) ->
3. [error location] (file:line)

### Type Analysis
- [type mismatches or issues found via hover]
- [nullable types that aren't handled]

### Investigation Points
- [specific lines/functions to examine further]
- [questions that remain unanswered]

### Suggested Fixes
- [potential approaches based on findings]
```

## Tips

- Start with `diagnostics` — the compiler often already knows about the issue
- Use `hover` liberally — type mismatches are the most common bug source
- Follow `goto_definition` chains to find where wrong values originate
- Check `find_references` to see if other callers handle the same edge case correctly
