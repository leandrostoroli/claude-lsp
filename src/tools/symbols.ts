import type {
  DocumentSymbol,
  SymbolInformation,
  SymbolKind,
} from 'vscode-languageserver-protocol';
import type { LanguageRouter } from '../lsp/types.js';
import { uriToFile } from '../lsp/uri.js';

// --- SymbolKind name mapping ---

const SYMBOL_KIND_NAMES: Record<SymbolKind, string> = {
  1: 'File',
  2: 'Module',
  3: 'Namespace',
  4: 'Package',
  5: 'Class',
  6: 'Method',
  7: 'Property',
  8: 'Field',
  9: 'Constructor',
  10: 'Enum',
  11: 'Interface',
  12: 'Function',
  13: 'Variable',
  14: 'Constant',
  15: 'String',
  16: 'Number',
  17: 'Boolean',
  18: 'Array',
  19: 'Object',
  20: 'Key',
  21: 'Null',
  22: 'EnumMember',
  23: 'Struct',
  24: 'Event',
  25: 'Operator',
  26: 'TypeParameter',
};

export function symbolKindName(kind: SymbolKind): string {
  return SYMBOL_KIND_NAMES[kind] ?? 'Unknown';
}

// --- Workspace Symbol ---

export interface WorkspaceSymbolParams {
  language: string;
  query: string;
}

export interface WorkspaceSymbolResult {
  name: string;
  kind: string;
  file: string;
  line: number;
  column: number;
}

/**
 * Execute a workspace/symbol request.
 * Searches for symbols matching the query across the entire workspace.
 */
export async function handleWorkspaceSymbol(
  params: WorkspaceSymbolParams,
  router: LanguageRouter,
): Promise<WorkspaceSymbolResult[]> {
  const client = await router.getClient(params.language);
  const symbols: SymbolInformation[] = await client.workspaceSymbol(
    params.query,
  );

  return symbols.map(formatSymbolInformation);
}

function formatSymbolInformation(sym: SymbolInformation): WorkspaceSymbolResult {
  const file = uriToFile(sym.location.uri);

  return {
    name: sym.name,
    kind: symbolKindName(sym.kind),
    file,
    line: sym.location.range.start.line + 1,
    column: sym.location.range.start.character + 1,
  };
}

// --- Document Symbols ---

export interface DocumentSymbolsParams {
  language: string;
  file: string;
}

export interface DocumentSymbolResult {
  name: string;
  detail?: string;
  kind: string;
  range: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
  selectionRange?: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
  children?: DocumentSymbolResult[];
}

/**
 * Execute a textDocument/documentSymbol request.
 * Returns a structured outline of functions, classes, interfaces, etc.
 * Handles both hierarchical (DocumentSymbol[]) and flat (SymbolInformation[])
 * responses from language servers.
 */
export async function handleDocumentSymbols(
  params: DocumentSymbolsParams,
  router: LanguageRouter,
): Promise<DocumentSymbolResult[]> {
  const client = await router.getClient(params.language);
  const symbols = await client.documentSymbols(params.file);

  if (!symbols || symbols.length === 0) {
    return [];
  }

  if (isDocumentSymbolArray(symbols)) {
    return symbols.map(formatDocumentSymbol);
  }

  return symbols.map(formatSymbolInformationAsDocumentResult);
}

function isDocumentSymbolArray(
  symbols: DocumentSymbol[] | SymbolInformation[],
): symbols is DocumentSymbol[] {
  return 'range' in symbols[0] && 'selectionRange' in symbols[0];
}

function formatDocumentSymbol(sym: DocumentSymbol): DocumentSymbolResult {
  const result: DocumentSymbolResult = {
    name: sym.name,
    kind: symbolKindName(sym.kind),
    range: {
      start: {
        line: sym.range.start.line + 1,
        column: sym.range.start.character + 1,
      },
      end: {
        line: sym.range.end.line + 1,
        column: sym.range.end.character + 1,
      },
    },
    selectionRange: {
      start: {
        line: sym.selectionRange.start.line + 1,
        column: sym.selectionRange.start.character + 1,
      },
      end: {
        line: sym.selectionRange.end.line + 1,
        column: sym.selectionRange.end.character + 1,
      },
    },
  };

  if (sym.detail) {
    result.detail = sym.detail;
  }

  if (sym.children && sym.children.length > 0) {
    result.children = sym.children.map(formatDocumentSymbol);
  }

  return result;
}

function formatSymbolInformationAsDocumentResult(
  sym: SymbolInformation,
): DocumentSymbolResult {
  const file = uriToFile(sym.location.uri);

  return {
    name: sym.name,
    kind: symbolKindName(sym.kind),
    range: {
      start: {
        line: sym.location.range.start.line + 1,
        column: sym.location.range.start.character + 1,
      },
      end: {
        line: sym.location.range.end.line + 1,
        column: sym.location.range.end.character + 1,
      },
    },
    // SymbolInformation carries a containerName but no selectionRange;
    // include file path as extra context since flat symbols lack hierarchy
    detail: sym.containerName
      ? `${sym.containerName} (${file})`
      : file,
  };
}
