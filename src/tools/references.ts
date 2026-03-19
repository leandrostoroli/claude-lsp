import type { Location } from 'vscode-languageserver-protocol';
import type { LanguageRouter } from '../lsp/types.js';
import { uriToFile } from '../lsp/uri.js';

export interface ReferencesParams {
  language: string;
  file: string;
  line: number;
  column: number;
}

export interface ReferenceLocation {
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface ReferencesResult {
  locations: ReferenceLocation[];
  totalCount: number;
}

/** Convert an LSP Location to a ReferenceLocation with 1-indexed positions. */
export function formatReferenceLocation(loc: Location): ReferenceLocation {
  return {
    file: uriToFile(loc.uri),
    line: loc.range.start.line + 1,
    column: loc.range.start.character + 1,
    endLine: loc.range.end.line + 1,
    endColumn: loc.range.end.character + 1,
  };
}

/**
 * Execute a find_references tool request.
 * Sends textDocument/references to the appropriate language server and returns
 * all reference locations.
 */
export async function handleReferences(
  params: ReferencesParams,
  router: LanguageRouter,
): Promise<ReferencesResult> {
  const client = await router.getClient(params.language);
  // Convert 1-indexed tool API positions to 0-indexed LSP positions
  const locations: Location[] = await client.findReferences(
    params.file,
    params.line - 1,
    params.column - 1,
  );

  return {
    locations: locations.map(formatReferenceLocation),
    totalCount: locations.length,
  };
}
