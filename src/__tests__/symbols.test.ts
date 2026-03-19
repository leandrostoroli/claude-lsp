import { describe, it, expect } from 'vitest';
import type {
  DocumentSymbol,
  SymbolInformation,
  SymbolKind,
} from 'vscode-languageserver-protocol';
import type { LanguageRouter, LspClient } from '../lsp/types.js';
import {
  symbolKindName,
  handleWorkspaceSymbol,
  handleDocumentSymbols,
} from '../tools/symbols.js';

function createMockRouter(client: Partial<LspClient>): LanguageRouter {
  return {
    getClient: async () => client as LspClient,
  };
}

// --- symbolKindName ---

describe('symbolKindName', () => {
  it('returns correct names for known kinds', () => {
    expect(symbolKindName(1)).toBe('File');
    expect(symbolKindName(5)).toBe('Class');
    expect(symbolKindName(6)).toBe('Method');
    expect(symbolKindName(12)).toBe('Function');
    expect(symbolKindName(11)).toBe('Interface');
    expect(symbolKindName(13)).toBe('Variable');
    expect(symbolKindName(26)).toBe('TypeParameter');
  });

  it('returns Unknown for unrecognized kinds', () => {
    expect(symbolKindName(99 as SymbolKind)).toBe('Unknown');
  });
});

// --- handleWorkspaceSymbol ---

describe('handleWorkspaceSymbol', () => {
  it('returns empty array when no symbols match', async () => {
    const router = createMockRouter({
      workspaceSymbol: async () => [],
    });

    const result = await handleWorkspaceSymbol(
      { language: 'typescript', query: 'nonexistent' },
      router,
    );

    expect(result).toEqual([]);
  });

  it('formats workspace symbols with 1-indexed positions', async () => {
    const symbols: SymbolInformation[] = [
      {
        name: 'MyClass',
        kind: 5, // Class
        location: {
          uri: 'file:///src/my-class.ts',
          range: {
            start: { line: 9, character: 0 },
            end: { line: 50, character: 1 },
          },
        },
      },
      {
        name: 'myFunction',
        kind: 12, // Function
        location: {
          uri: 'file:///src/utils.ts',
          range: {
            start: { line: 0, character: 7 },
            end: { line: 5, character: 1 },
          },
        },
      },
    ];

    const router = createMockRouter({
      workspaceSymbol: async () => symbols,
    });

    const result = await handleWorkspaceSymbol(
      { language: 'typescript', query: 'my' },
      router,
    );

    expect(result).toEqual([
      {
        name: 'MyClass',
        kind: 'Class',
        file: '/src/my-class.ts',
        line: 10,
        column: 1,
      },
      {
        name: 'myFunction',
        kind: 'Function',
        file: '/src/utils.ts',
        line: 1,
        column: 8,
      },
    ]);
  });

  it('strips file:// prefix from URIs', async () => {
    const symbols: SymbolInformation[] = [
      {
        name: 'Foo',
        kind: 5,
        location: {
          uri: 'file:///Users/dev/project/foo.ts',
          range: {
            start: { line: 0, character: 0 },
            end: { line: 0, character: 10 },
          },
        },
      },
    ];

    const router = createMockRouter({
      workspaceSymbol: async () => symbols,
    });

    const result = await handleWorkspaceSymbol(
      { language: 'typescript', query: 'Foo' },
      router,
    );

    expect(result[0].file).toBe('/Users/dev/project/foo.ts');
  });

  it('handles URIs without file:// prefix', async () => {
    const symbols: SymbolInformation[] = [
      {
        name: 'Bar',
        kind: 12,
        location: {
          uri: '/some/path.ts',
          range: {
            start: { line: 0, character: 0 },
            end: { line: 0, character: 5 },
          },
        },
      },
    ];

    const router = createMockRouter({
      workspaceSymbol: async () => symbols,
    });

    const result = await handleWorkspaceSymbol(
      { language: 'typescript', query: 'Bar' },
      router,
    );

    expect(result[0].file).toBe('/some/path.ts');
  });

  it('passes the query to the LSP client', async () => {
    let capturedQuery = '';
    const router = createMockRouter({
      workspaceSymbol: async (query) => {
        capturedQuery = query;
        return [];
      },
    });

    await handleWorkspaceSymbol(
      { language: 'rust', query: 'struct Handler' },
      router,
    );

    expect(capturedQuery).toBe('struct Handler');
  });

  it('passes the language to the router', async () => {
    let requestedLang = '';
    const router: LanguageRouter = {
      getClient: async (lang) => {
        requestedLang = lang;
        return { workspaceSymbol: async () => [] } as unknown as LspClient;
      },
    };

    await handleWorkspaceSymbol(
      { language: 'go', query: 'main' },
      router,
    );

    expect(requestedLang).toBe('go');
  });
});

// --- handleDocumentSymbols ---

describe('handleDocumentSymbols', () => {
  it('returns empty array when no symbols found', async () => {
    const router = createMockRouter({
      documentSymbols: async () => [],
    });

    const result = await handleDocumentSymbols(
      { language: 'typescript', file: '/empty.ts' },
      router,
    );

    expect(result).toEqual([]);
  });

  it('formats hierarchical DocumentSymbol responses', async () => {
    const symbols: DocumentSymbol[] = [
      {
        name: 'MyClass',
        kind: 5,
        range: {
          start: { line: 0, character: 0 },
          end: { line: 20, character: 1 },
        },
        selectionRange: {
          start: { line: 0, character: 6 },
          end: { line: 0, character: 13 },
        },
        children: [
          {
            name: 'constructor',
            kind: 9,
            detail: '(name: string)',
            range: {
              start: { line: 1, character: 2 },
              end: { line: 3, character: 3 },
            },
            selectionRange: {
              start: { line: 1, character: 2 },
              end: { line: 1, character: 13 },
            },
          },
          {
            name: 'getName',
            kind: 6,
            detail: '(): string',
            range: {
              start: { line: 5, character: 2 },
              end: { line: 7, character: 3 },
            },
            selectionRange: {
              start: { line: 5, character: 2 },
              end: { line: 5, character: 9 },
            },
          },
        ],
      },
    ];

    const router = createMockRouter({
      documentSymbols: async () => symbols,
    });

    const result = await handleDocumentSymbols(
      { language: 'typescript', file: '/src/my-class.ts' },
      router,
    );

    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('MyClass');
    expect(result[0].kind).toBe('Class');
    expect(result[0].range.start).toEqual({ line: 1, column: 1 });
    expect(result[0].range.end).toEqual({ line: 21, column: 2 });
    expect(result[0].selectionRange!.start).toEqual({ line: 1, column: 7 });

    expect(result[0].children).toHaveLength(2);
    expect(result[0].children![0].name).toBe('constructor');
    expect(result[0].children![0].kind).toBe('Constructor');
    expect(result[0].children![0].detail).toBe('(name: string)');
    expect(result[0].children![1].name).toBe('getName');
    expect(result[0].children![1].kind).toBe('Method');
  });

  it('formats flat SymbolInformation responses', async () => {
    const symbols: SymbolInformation[] = [
      {
        name: 'main',
        kind: 12,
        containerName: 'module',
        location: {
          uri: 'file:///src/main.py',
          range: {
            start: { line: 0, character: 4 },
            end: { line: 10, character: 0 },
          },
        },
      },
      {
        name: 'helper',
        kind: 12,
        location: {
          uri: 'file:///src/main.py',
          range: {
            start: { line: 12, character: 4 },
            end: { line: 15, character: 0 },
          },
        },
      },
    ];

    const router = createMockRouter({
      documentSymbols: async () => symbols,
    });

    const result = await handleDocumentSymbols(
      { language: 'python', file: '/src/main.py' },
      router,
    );

    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('main');
    expect(result[0].kind).toBe('Function');
    expect(result[0].range.start).toEqual({ line: 1, column: 5 });
    expect(result[0].detail).toBe('module (/src/main.py)');
    expect(result[0].selectionRange).toBeUndefined();

    expect(result[1].name).toBe('helper');
    expect(result[1].detail).toBe('/src/main.py');
  });

  it('omits detail from DocumentSymbol when not present', async () => {
    const symbols: DocumentSymbol[] = [
      {
        name: 'x',
        kind: 13,
        range: {
          start: { line: 0, character: 0 },
          end: { line: 0, character: 10 },
        },
        selectionRange: {
          start: { line: 0, character: 4 },
          end: { line: 0, character: 5 },
        },
      },
    ];

    const router = createMockRouter({
      documentSymbols: async () => symbols,
    });

    const result = await handleDocumentSymbols(
      { language: 'typescript', file: '/src/x.ts' },
      router,
    );

    expect(result[0].detail).toBeUndefined();
  });

  it('omits children when empty', async () => {
    const symbols: DocumentSymbol[] = [
      {
        name: 'standalone',
        kind: 12,
        range: {
          start: { line: 0, character: 0 },
          end: { line: 2, character: 1 },
        },
        selectionRange: {
          start: { line: 0, character: 9 },
          end: { line: 0, character: 19 },
        },
        children: [],
      },
    ];

    const router = createMockRouter({
      documentSymbols: async () => symbols,
    });

    const result = await handleDocumentSymbols(
      { language: 'typescript', file: '/src/fn.ts' },
      router,
    );

    expect(result[0].children).toBeUndefined();
  });

  it('passes file to the client', async () => {
    let capturedFile = '';
    const router = createMockRouter({
      documentSymbols: async (file) => {
        capturedFile = file;
        return [];
      },
    });

    await handleDocumentSymbols(
      { language: 'typescript', file: '/specific/path.ts' },
      router,
    );

    expect(capturedFile).toBe('/specific/path.ts');
  });
});
