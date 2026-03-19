import type { Location } from 'vscode-languageserver-protocol';
import type { LanguageRouter } from '../lsp/types.js';
import { uriToFile } from '../lsp/uri.js';

export interface DefinitionParams {
  language: string;
  file: string;
  line: number;
  column: number;
}

export interface DefinitionLocation {
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface DefinitionResult {
  locations: DefinitionLocation[];
}

/** Convert an LSP Location to a DefinitionLocation with 1-indexed positions. */
export function formatLocation(loc: Location): DefinitionLocation {
  return {
    file: uriToFile(loc.uri),
    line: loc.range.start.line + 1,
    column: loc.range.start.character + 1,
    endLine: loc.range.end.line + 1,
    endColumn: loc.range.end.character + 1,
  };
}

/**
 * Execute a goto_definition tool request.
 * Sends textDocument/definition to the appropriate language server and returns
 * the definition location(s). Handles single Location, Location[], and null responses.
 */
export async function handleDefinition(
  params: DefinitionParams,
  router: LanguageRouter,
): Promise<DefinitionResult> {
  const client = await router.getClient(params.language);
  // Convert 1-indexed tool API positions to 0-indexed LSP positions
  const result = await client.gotoDefinition(
    params.file,
    params.line - 1,
    params.column - 1,
  );

  if (!result) {
    return { locations: [] };
  }

  if (Array.isArray(result)) {
    return { locations: result.map(formatLocation) };
  }

  return { locations: [formatLocation(result)] };
}
