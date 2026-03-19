import { describe, it, expect } from 'vitest';
import type { Hover, MarkupContent } from 'vscode-languageserver-protocol';
import type { LanguageRouter, LspClient } from '../lsp/types.js';
import { formatHoverContents, handleHover } from '../tools/hover.js';

// --- formatHoverContents ---

describe('formatHoverContents', () => {
  it('handles MarkupContent with markdown', () => {
    const contents: MarkupContent = {
      kind: 'markdown',
      value: '```typescript\nconst x: number\n```\n\nA variable.',
    };
    expect(formatHoverContents(contents)).toBe(
      '```typescript\nconst x: number\n```\n\nA variable.',
    );
  });

  it('handles MarkupContent with plaintext', () => {
    const contents: MarkupContent = {
      kind: 'plaintext',
      value: 'some plain text',
    };
    expect(formatHoverContents(contents)).toBe('some plain text');
  });

  it('handles a plain string MarkedString', () => {
    expect(formatHoverContents('hello world')).toBe('hello world');
  });

  it('handles a language-tagged MarkedString', () => {
    const contents = { language: 'python', value: 'def foo(): ...' };
    expect(formatHoverContents(contents)).toBe(
      '```python\ndef foo(): ...\n```',
    );
  });

  it('handles an array of MarkedStrings', () => {
    const contents = [
      { language: 'typescript', value: 'function add(a: number, b: number): number' },
      'Adds two numbers together.',
    ];
    const result = formatHoverContents(contents);
    expect(result).toContain('```typescript');
    expect(result).toContain('function add');
    expect(result).toContain('---');
    expect(result).toContain('Adds two numbers together.');
  });

  it('handles an empty array of MarkedStrings', () => {
    expect(formatHoverContents([])).toBe('');
  });
});

// --- handleHover ---

function createMockRouter(client: Partial<LspClient>): LanguageRouter {
  return {
    getClient: async () => client as LspClient,
  };
}

describe('handleHover', () => {
  it('returns null when the LSP returns no hover', async () => {
    const router = createMockRouter({
      hover: async () => null,
    });

    const result = await handleHover(
      { language: 'typescript', file: '/src/index.ts', line: 1, column: 1 },
      router,
    );

    expect(result).toBeNull();
  });

  it('returns formatted content from MarkupContent hover', async () => {
    const hover: Hover = {
      contents: {
        kind: 'markdown',
        value: '```ts\nconst x: string\n```',
      },
    };
    const router = createMockRouter({
      hover: async () => hover,
    });

    const result = await handleHover(
      { language: 'typescript', file: '/src/index.ts', line: 5, column: 3 },
      router,
    );

    expect(result).not.toBeNull();
    expect(result!.content).toBe('```ts\nconst x: string\n```');
    expect(result!.range).toBeUndefined();
  });

  it('includes range when provided by LSP (converted to 1-indexed)', async () => {
    const hover: Hover = {
      contents: { kind: 'markdown', value: 'info' },
      range: {
        start: { line: 4, character: 2 },
        end: { line: 4, character: 10 },
      },
    };
    const router = createMockRouter({
      hover: async () => hover,
    });

    const result = await handleHover(
      { language: 'typescript', file: '/src/index.ts', line: 5, column: 3 },
      router,
    );

    expect(result).not.toBeNull();
    expect(result!.range).toEqual({
      start: { line: 5, column: 3 },
      end: { line: 5, column: 11 },
    });
  });

  it('passes language to router.getClient', async () => {
    let requestedLanguage = '';
    const router: LanguageRouter = {
      getClient: async (lang) => {
        requestedLanguage = lang;
        return { hover: async () => null } as unknown as LspClient;
      },
    };

    await handleHover(
      { language: 'python', file: '/main.py', line: 1, column: 1 },
      router,
    );

    expect(requestedLanguage).toBe('python');
  });

  it('converts 1-indexed input to 0-indexed before calling client', async () => {
    let capturedArgs: [string, number, number] = ['', 0, 0];
    const router = createMockRouter({
      hover: async (file, line, column) => {
        capturedArgs = [file, line, column];
        return null;
      },
    });

    await handleHover(
      { language: 'typescript', file: '/src/foo.ts', line: 10, column: 5 },
      router,
    );

    // Tool API is 1-indexed, LSP is 0-indexed
    expect(capturedArgs).toEqual(['/src/foo.ts', 9, 4]);
  });
});
