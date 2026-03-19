import { describe, it, expect, beforeEach } from 'vitest';
import type { Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-protocol';
import { DiagnosticsStore } from '../diagnostics-store.js';

function makeDiagnostic(message: string, severity: DiagnosticSeverity = 1 as DiagnosticSeverity): Diagnostic {
  return {
    range: {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 10 },
    },
    message,
    severity,
  };
}

describe('DiagnosticsStore', () => {
  let store: DiagnosticsStore;

  beforeEach(() => {
    store = new DiagnosticsStore();
  });

  describe('set()', () => {
    it('stores diagnostics for a URI', () => {
      const diags = [makeDiagnostic('error')];
      store.set('file:///a.ts', diags);

      expect(store.get('file:///a.ts')).toBe(diags);
    });

    it('replaces previous diagnostics for same URI', () => {
      store.set('file:///a.ts', [makeDiagnostic('old')]);
      const newDiags = [makeDiagnostic('new')];
      store.set('file:///a.ts', newDiags);

      expect(store.get('file:///a.ts')).toBe(newDiags);
    });

    it('removes entry when diagnostics array is empty', () => {
      store.set('file:///a.ts', [makeDiagnostic('error')]);
      store.set('file:///a.ts', []);

      expect(store.has('file:///a.ts')).toBe(false);
      expect(store.get('file:///a.ts')).toBeUndefined();
    });
  });

  describe('get()', () => {
    it('returns undefined for unknown URI', () => {
      expect(store.get('file:///unknown.ts')).toBeUndefined();
    });

    it('returns diagnostics for a known URI', () => {
      const diags = [makeDiagnostic('err')];
      store.set('file:///a.ts', diags);

      expect(store.get('file:///a.ts')).toBe(diags);
    });
  });

  describe('getAll()', () => {
    it('returns empty map when no diagnostics', () => {
      expect(store.getAll().size).toBe(0);
    });

    it('returns all stored diagnostics', () => {
      store.set('file:///a.ts', [makeDiagnostic('err a')]);
      store.set('file:///b.ts', [makeDiagnostic('err b')]);

      const all = store.getAll();

      expect(all.size).toBe(2);
      expect(all.has('file:///a.ts')).toBe(true);
      expect(all.has('file:///b.ts')).toBe(true);
    });

    it('returns a copy (mutations do not affect the store)', () => {
      store.set('file:///a.ts', [makeDiagnostic('err')]);

      const all = store.getAll();
      all.delete('file:///a.ts');

      expect(store.has('file:///a.ts')).toBe(true);
    });
  });

  describe('has()', () => {
    it('returns false for unknown URI', () => {
      expect(store.has('file:///unknown.ts')).toBe(false);
    });

    it('returns true for known URI', () => {
      store.set('file:///a.ts', [makeDiagnostic('err')]);
      expect(store.has('file:///a.ts')).toBe(true);
    });
  });

  describe('delete()', () => {
    it('removes diagnostics for a URI', () => {
      store.set('file:///a.ts', [makeDiagnostic('err')]);

      expect(store.delete('file:///a.ts')).toBe(true);
      expect(store.has('file:///a.ts')).toBe(false);
    });

    it('returns false when URI not present', () => {
      expect(store.delete('file:///unknown.ts')).toBe(false);
    });
  });

  describe('clear()', () => {
    it('removes all diagnostics', () => {
      store.set('file:///a.ts', [makeDiagnostic('err a')]);
      store.set('file:///b.ts', [makeDiagnostic('err b')]);

      store.clear();

      expect(store.fileCount).toBe(0);
      expect(store.totalCount).toBe(0);
    });
  });

  describe('fileCount', () => {
    it('returns 0 for empty store', () => {
      expect(store.fileCount).toBe(0);
    });

    it('counts files with diagnostics', () => {
      store.set('file:///a.ts', [makeDiagnostic('err a')]);
      store.set('file:///b.ts', [makeDiagnostic('err b')]);

      expect(store.fileCount).toBe(2);
    });

    it('does not count files after empty-array set', () => {
      store.set('file:///a.ts', [makeDiagnostic('err')]);
      store.set('file:///a.ts', []);

      expect(store.fileCount).toBe(0);
    });
  });

  describe('totalCount', () => {
    it('returns 0 for empty store', () => {
      expect(store.totalCount).toBe(0);
    });

    it('counts total diagnostics across all files', () => {
      store.set('file:///a.ts', [
        makeDiagnostic('err 1'),
        makeDiagnostic('err 2'),
      ]);
      store.set('file:///b.ts', [makeDiagnostic('err 3')]);

      expect(store.totalCount).toBe(3);
    });

    it('updates when diagnostics are replaced', () => {
      store.set('file:///a.ts', [
        makeDiagnostic('err 1'),
        makeDiagnostic('err 2'),
      ]);
      expect(store.totalCount).toBe(2);

      store.set('file:///a.ts', [makeDiagnostic('err 1')]);
      expect(store.totalCount).toBe(1);
    });
  });
});
