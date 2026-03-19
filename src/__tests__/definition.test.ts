import { describe, it, expect } from 'vitest';
import type { Location } from 'vscode-languageserver-protocol';
import type { LanguageRouter, LspClient } from '../lsp/types.js';
import { formatLocation, handleDefinition } from '../tools/definition.js';

function createMockRouter(client: Partial<LspClient>): LanguageRouter {
  return {
    getClient: async () => client as LspClient,
  };
}

// --- formatLocation ---

describe('formatLocation', () => {
  it('converts 0-indexed LSP positions to 1-indexed', () => {
    const loc: Location = {
      uri: 'file:///src/foo.ts',
      range: {
        start: { line: 9, character: 4 },
        end: { line: 9, character: 14 },
      },
    };

    const result = formatLocation(loc);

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

    expect(formatLocation(loc).file).toBe('/Users/dev/project/bar.ts');
  });

  it('handles URIs without file:// prefix', () => {
    const loc: Location = {
      uri: '/some/path.ts',
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 5 },
      },
    };

    expect(formatLocation(loc).file).toBe('/some/path.ts');
  });
});

// --- handleDefinition ---

describe('handleDefinition', () => {
  it('returns empty locations when LSP returns null', async () => {
    const router = createMockRouter({
      gotoDefinition: async () => null,
    });

    const result = await handleDefinition(
      { language: 'typescript', file: '/src/index.ts', line: 1, column: 1 },
      router,
    );

    expect(result.locations).toEqual([]);
  });

  it('returns a single location when LSP returns one Location', async () => {
    const location: Location = {
      uri: 'file:///src/types.ts',
      range: {
        start: { line: 4, character: 6 },
        end: { line: 4, character: 15 },
      },
    };

    const router = createMockRouter({
      gotoDefinition: async () => location,
    });

    const result = await handleDefinition(
      { language: 'typescript', file: '/src/index.ts', line: 10, column: 5 },
      router,
    );

    expect(result.locations).toHaveLength(1);
    expect(result.locations[0]).toEqual({
      file: '/src/types.ts',
      line: 5,
      column: 7,
      endLine: 5,
      endColumn: 16,
    });
  });

  it('returns multiple locations when LSP returns Location[]', async () => {
    const locations: Location[] = [
      {
        uri: 'file:///src/a.ts',
        range: {
          start: { line: 0, character: 0 },
          end: { line: 0, character: 10 },
        },
      },
      {
        uri: 'file:///src/b.ts',
        range: {
          start: { line: 5, character: 2 },
          end: { line: 5, character: 12 },
        },
      },
    ];

    const router = createMockRouter({
      gotoDefinition: async () => locations,
    });

    const result = await handleDefinition(
      { language: 'typescript', file: '/src/index.ts', line: 1, column: 1 },
      router,
    );

    expect(result.locations).toHaveLength(2);
    expect(result.locations[0].file).toBe('/src/a.ts');
    expect(result.locations[0].line).toBe(1);
    expect(result.locations[1].file).toBe('/src/b.ts');
    expect(result.locations[1].line).toBe(6);
    expect(result.locations[1].column).toBe(3);
  });

  it('returns empty locations when LSP returns empty array', async () => {
    const router = createMockRouter({
      gotoDefinition: async () => [],
    });

    const result = await handleDefinition(
      { language: 'typescript', file: '/src/index.ts', line: 1, column: 1 },
      router,
    );

    expect(result.locations).toEqual([]);
  });

  it('passes language to router.getClient', async () => {
    let requestedLanguage = '';
    const router: LanguageRouter = {
      getClient: async (lang) => {
        requestedLanguage = lang;
        return { gotoDefinition: async () => null } as unknown as LspClient;
      },
    };

    await handleDefinition(
      { language: 'python', file: '/main.py', line: 1, column: 1 },
      router,
    );

    expect(requestedLanguage).toBe('python');
  });

  it('converts 1-indexed input to 0-indexed before calling client', async () => {
    let capturedArgs: [string, number, number] = ['', 0, 0];
    const router = createMockRouter({
      gotoDefinition: async (file, line, column) => {
        capturedArgs = [file, line, column];
        return null;
      },
    });

    await handleDefinition(
      { language: 'typescript', file: '/src/foo.ts', line: 10, column: 5 },
      router,
    );

    // Tool API is 1-indexed, LSP is 0-indexed
    expect(capturedArgs).toEqual(['/src/foo.ts', 9, 4]);
  });
});
