import { describe, it, expect } from 'vitest';
import type { Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-protocol';
import type { LanguageRouter, LspClient } from '../lsp/types.js';
import {
  severityName,
  passesSeverityFilter,
  formatDiagnostic,
  handleDiagnostics,
} from '../tools/diagnostics.js';

function createMockRouter(client: Partial<LspClient>): LanguageRouter {
  return {
    getClient: async () => client as LspClient,
  };
}

function makeDiagnostic(overrides: Partial<Diagnostic> = {}): Diagnostic {
  return {
    range: {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 10 },
    },
    message: 'test diagnostic',
    ...overrides,
  };
}

// --- severityName ---

describe('severityName', () => {
  it('maps LSP severity 1 to error', () => {
    expect(severityName(1 as DiagnosticSeverity)).toBe('error');
  });

  it('maps LSP severity 2 to warning', () => {
    expect(severityName(2 as DiagnosticSeverity)).toBe('warning');
  });

  it('maps LSP severity 3 to info', () => {
    expect(severityName(3 as DiagnosticSeverity)).toBe('info');
  });

  it('maps LSP severity 4 to hint', () => {
    expect(severityName(4 as DiagnosticSeverity)).toBe('hint');
  });

  it('returns unknown for undefined severity', () => {
    expect(severityName(undefined)).toBe('unknown');
  });

  it('returns unknown for unrecognized severity', () => {
    expect(severityName(99 as DiagnosticSeverity)).toBe('unknown');
  });
});

// --- passesSeverityFilter ---

describe('passesSeverityFilter', () => {
  it('passes all diagnostics when no filter', () => {
    expect(passesSeverityFilter(makeDiagnostic({ severity: 1 }))).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 4 }))).toBe(true);
  });

  it('error filter includes only errors', () => {
    expect(passesSeverityFilter(makeDiagnostic({ severity: 1 }), 'error')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 2 }), 'error')).toBe(false);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 3 }), 'error')).toBe(false);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 4 }), 'error')).toBe(false);
  });

  it('warning filter includes errors and warnings', () => {
    expect(passesSeverityFilter(makeDiagnostic({ severity: 1 }), 'warning')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 2 }), 'warning')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 3 }), 'warning')).toBe(false);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 4 }), 'warning')).toBe(false);
  });

  it('info filter includes errors, warnings, and info', () => {
    expect(passesSeverityFilter(makeDiagnostic({ severity: 1 }), 'info')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 2 }), 'info')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 3 }), 'info')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 4 }), 'info')).toBe(false);
  });

  it('hint filter includes all severities', () => {
    expect(passesSeverityFilter(makeDiagnostic({ severity: 1 }), 'hint')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 2 }), 'hint')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 3 }), 'hint')).toBe(true);
    expect(passesSeverityFilter(makeDiagnostic({ severity: 4 }), 'hint')).toBe(true);
  });

  it('treats undefined severity as hint (least severe)', () => {
    expect(passesSeverityFilter(makeDiagnostic({ severity: undefined }), 'error')).toBe(false);
    expect(passesSeverityFilter(makeDiagnostic({ severity: undefined }), 'hint')).toBe(true);
  });
});

// --- formatDiagnostic ---

describe('formatDiagnostic', () => {
  it('converts 0-indexed LSP positions to 1-indexed', () => {
    const diag = makeDiagnostic({
      range: {
        start: { line: 4, character: 2 },
        end: { line: 4, character: 15 },
      },
      severity: 1,
      message: 'Type error',
    });

    const entry = formatDiagnostic('/src/foo.ts', diag);

    expect(entry.range.start).toEqual({ line: 5, column: 3 });
    expect(entry.range.end).toEqual({ line: 5, column: 16 });
  });

  it('includes file, severity, and message', () => {
    const diag = makeDiagnostic({
      severity: 2,
      message: 'Unused variable',
    });

    const entry = formatDiagnostic('/src/bar.ts', diag);

    expect(entry.file).toBe('/src/bar.ts');
    expect(entry.severity).toBe('warning');
    expect(entry.message).toBe('Unused variable');
  });

  it('includes source when present', () => {
    const diag = makeDiagnostic({
      severity: 1,
      message: 'err',
      source: 'typescript',
    });

    const entry = formatDiagnostic('/a.ts', diag);
    expect(entry.source).toBe('typescript');
  });

  it('omits source when not present', () => {
    const diag = makeDiagnostic({ message: 'err' });
    const entry = formatDiagnostic('/a.ts', diag);
    expect(entry.source).toBeUndefined();
  });

  it('includes code when present', () => {
    const diag = makeDiagnostic({
      severity: 1,
      message: 'err',
      code: 2304,
    });

    const entry = formatDiagnostic('/a.ts', diag);
    expect(entry.code).toBe(2304);
  });

  it('includes string code when present', () => {
    const diag = makeDiagnostic({
      severity: 2,
      message: 'err',
      code: 'no-unused-vars',
    });

    const entry = formatDiagnostic('/a.ts', diag);
    expect(entry.code).toBe('no-unused-vars');
  });

  it('omits code when not present', () => {
    const diag = makeDiagnostic({ message: 'err' });
    const entry = formatDiagnostic('/a.ts', diag);
    expect(entry.code).toBeUndefined();
  });
});

// --- handleDiagnostics ---

describe('handleDiagnostics', () => {
  it('returns empty result when no diagnostics', async () => {
    const router = createMockRouter({
      diagnostics: async () => new Map(),
    });

    const result = await handleDiagnostics(
      { language: 'typescript' },
      router,
    );

    expect(result.entries).toEqual([]);
    expect(result.fileCount).toBe(0);
    expect(result.totalCount).toBe(0);
  });

  it('returns diagnostics for a specific file', async () => {
    const diags = new Map<string, Diagnostic[]>([
      ['/src/index.ts', [
        makeDiagnostic({ severity: 1, message: 'Error here' }),
      ]],
    ]);

    const router = createMockRouter({
      diagnostics: async () => diags,
    });

    const result = await handleDiagnostics(
      { language: 'typescript', file: '/src/index.ts' },
      router,
    );

    expect(result.totalCount).toBe(1);
    expect(result.fileCount).toBe(1);
    expect(result.entries[0].file).toBe('/src/index.ts');
    expect(result.entries[0].severity).toBe('error');
    expect(result.entries[0].message).toBe('Error here');
  });

  it('returns diagnostics across multiple files', async () => {
    const diags = new Map<string, Diagnostic[]>([
      ['/src/a.ts', [
        makeDiagnostic({ severity: 1, message: 'Error in a' }),
      ]],
      ['/src/b.ts', [
        makeDiagnostic({ severity: 2, message: 'Warning in b' }),
      ]],
    ]);

    const router = createMockRouter({
      diagnostics: async () => diags,
    });

    const result = await handleDiagnostics(
      { language: 'typescript' },
      router,
    );

    expect(result.totalCount).toBe(2);
    expect(result.fileCount).toBe(2);
  });

  it('filters by severity', async () => {
    const diags = new Map<string, Diagnostic[]>([
      ['/src/index.ts', [
        makeDiagnostic({ severity: 1, message: 'Error' }),
        makeDiagnostic({ severity: 2, message: 'Warning' }),
        makeDiagnostic({ severity: 3, message: 'Info' }),
        makeDiagnostic({ severity: 4, message: 'Hint' }),
      ]],
    ]);

    const router = createMockRouter({
      diagnostics: async () => diags,
    });

    const result = await handleDiagnostics(
      { language: 'typescript', severity: 'warning' },
      router,
    );

    expect(result.totalCount).toBe(2);
    expect(result.entries.map((e) => e.severity)).toEqual(['error', 'warning']);
  });

  it('passes language to router.getClient', async () => {
    let requestedLanguage = '';
    const router: LanguageRouter = {
      getClient: async (lang) => {
        requestedLanguage = lang;
        return { diagnostics: async () => new Map() } as unknown as LspClient;
      },
    };

    await handleDiagnostics({ language: 'python' }, router);

    expect(requestedLanguage).toBe('python');
  });

  it('passes file to client.diagnostics', async () => {
    let capturedFile: string | undefined;
    const router = createMockRouter({
      diagnostics: async (file) => {
        capturedFile = file;
        return new Map();
      },
    });

    await handleDiagnostics(
      { language: 'typescript', file: '/src/specific.ts' },
      router,
    );

    expect(capturedFile).toBe('/src/specific.ts');
  });

  it('passes undefined file when not specified', async () => {
    let capturedFile: string | undefined = 'should-be-replaced';
    const router = createMockRouter({
      diagnostics: async (file) => {
        capturedFile = file;
        return new Map();
      },
    });

    await handleDiagnostics({ language: 'typescript' }, router);

    expect(capturedFile).toBeUndefined();
  });

  it('counts unique files in results after filtering', async () => {
    const diags = new Map<string, Diagnostic[]>([
      ['/src/a.ts', [
        makeDiagnostic({ severity: 1, message: 'Error in a' }),
      ]],
      ['/src/b.ts', [
        makeDiagnostic({ severity: 4, message: 'Hint in b' }),
      ]],
    ]);

    const router = createMockRouter({
      diagnostics: async () => diags,
    });

    const result = await handleDiagnostics(
      { language: 'typescript', severity: 'error' },
      router,
    );

    expect(result.totalCount).toBe(1);
    expect(result.fileCount).toBe(1);
  });
});
