import { describe, it, expect } from 'vitest';
import type { Location } from 'vscode-languageserver-protocol';
import type { LanguageRouter, LspClient } from '../lsp/types.js';
import { formatReferenceLocation, handleReferences } from '../tools/references.js';

function createMockRouter(client: Partial<LspClient>): LanguageRouter {
  return {
    getClient: async () => client as LspClient,
  };
}

// --- formatReferenceLocation ---

describe('formatReferenceLocation', () => {
  it('converts 0-indexed LSP positions to 1-indexed', () => {
    const loc: Location = {
      uri: 'file:///src/foo.ts',
      range: {
        start: { line: 9, character: 4 },
        end: { line: 9, character: 14 },
      },
    };

    const result = formatReferenceLocation(loc);

    expect(result).toEqual({
      file: '/src/foo.ts',
      line: 10,
      column: 5,
      endLine: 10,
      endColumn: 15,
    });
  });

  it('strips file:// prefix from URI', () => {
    const loc: Location = {
      uri: 'file:///Users/dev/project/bar.ts',
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 5 },
      },
    };

    expect(formatReferenceLocation(loc).file).toBe('/Users/dev/project/bar.ts');
  });

  it('handles URIs without file:// prefix', () => {
    const loc: Location = {
      uri: '/some/path.ts',
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 5 },
      },
    };

    expect(formatReferenceLocation(loc).file).toBe('/some/path.ts');
  });
});

// --- handleReferences ---

describe('handleReferences', () => {
  it('returns empty result when no references found', async () => {
    const router = createMockRouter({
      findReferences: async () => [],
    });

    const result = await handleReferences(
      { language: 'typescript', file: '/src/index.ts', line: 1, column: 1 },
      router,
    );

    expect(result.locations).toEqual([]);
    expect(result.totalCount).toBe(0);
  });

  it('returns formatted references with correct count', async () => {
    const locations: Location[] = [
      {
        uri: 'file:///src/a.ts',
        range: {
          start: { line: 0, character: 4 },
          end: { line: 0, character: 10 },
        },
      },
      {
        uri: 'file:///src/b.ts',
        range: {
          start: { line: 5, character: 2 },
          end: { line: 5, character: 8 },
        },
      },
      {
        uri: 'file:///src/c.ts',
        range: {
          start: { line: 12, character: 0 },
          end: { line: 12, character: 6 },
        },
      },
    ];

    const router = createMockRouter({
      findReferences: async () => locations,
    });

    const result = await handleReferences(
      { language: 'typescript', file: '/src/index.ts', line: 1, column: 5 },
      router,
    );

    expect(result.totalCount).toBe(3);
    expect(result.locations).toHaveLength(3);
    expect(result.locations[0]).toEqual({
      file: '/src/a.ts',
      line: 1,
      column: 5,
      endLine: 1,
      endColumn: 11,
    });
    expect(result.locations[1]).toEqual({
      file: '/src/b.ts',
      line: 6,
      column: 3,
      endLine: 6,
      endColumn: 9,
    });
    expect(result.locations[2]).toEqual({
      file: '/src/c.ts',
      line: 13,
      column: 1,
      endLine: 13,
      endColumn: 7,
    });
  });

  it('passes language to router.getClient', async () => {
    let requestedLanguage = '';
    const router: LanguageRouter = {
      getClient: async (lang) => {
        requestedLanguage = lang;
        return { findReferences: async () => [] } as unknown as LspClient;
      },
    };

    await handleReferences(
      { language: 'python', file: '/main.py', line: 1, column: 1 },
      router,
    );

    expect(requestedLanguage).toBe('python');
  });

  it('converts 1-indexed input to 0-indexed before calling client', async () => {
    let capturedArgs: [string, number, number] = ['', 0, 0];
    const router = createMockRouter({
      findReferences: async (file, line, column) => {
        capturedArgs = [file, line, column];
        return [];
      },
    });

    await handleReferences(
      { language: 'typescript', file: '/src/foo.ts', line: 10, column: 5 },
      router,
    );

    // Tool API is 1-indexed, LSP is 0-indexed
    expect(capturedArgs).toEqual(['/src/foo.ts', 9, 4]);
  });

  it('handles references across multiple files', async () => {
    const locations: Location[] = [
      {
        uri: 'file:///src/types.ts',
        range: {
          start: { line: 3, character: 13 },
          end: { line: 3, character: 22 },
        },
      },
      {
        uri: 'file:///src/impl.ts',
        range: {
          start: { line: 10, character: 7 },
          end: { line: 10, character: 16 },
        },
      },
    ];

    const router = createMockRouter({
      findReferences: async () => locations,
    });

    const result = await handleReferences(
      { language: 'typescript', file: '/src/types.ts', line: 4, column: 14 },
      router,
    );

    expect(result.totalCount).toBe(2);
    const files = result.locations.map((l) => l.file);
    expect(files).toContain('/src/types.ts');
    expect(files).toContain('/src/impl.ts');
  });
});
