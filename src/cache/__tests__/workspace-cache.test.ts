import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import type { Diagnostic } from 'vscode-languageserver-protocol';
import type { DocumentSymbolResult } from '../../tools/symbols.js';
import { WorkspaceCache, projectHash, cacheDir } from '../workspace-cache.js';

// --- Helpers ---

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

function makeSymbol(name: string): DocumentSymbolResult {
  return {
    name,
    kind: 'Function',
    range: {
      start: { line: 1, column: 1 },
      end: { line: 5, column: 2 },
    },
  };
}

// --- projectHash ---

describe('projectHash', () => {
  it('returns a 16-character hex string', () => {
    const hash = projectHash('/home/user/my-project');
    expect(hash).toMatch(/^[a-f0-9]{16}$/);
  });

  it('returns different hashes for different paths', () => {
    expect(projectHash('/project-a')).not.toBe(projectHash('/project-b'));
  });

  it('returns same hash for same path', () => {
    expect(projectHash('/my-project')).toBe(projectHash('/my-project'));
  });
});

// --- cacheDir ---

describe('cacheDir', () => {
  it('returns a path under ~/.claude-lsp/cache/', () => {
    const dir = cacheDir('/my-project');
    expect(dir).toContain('.claude-lsp');
    expect(dir).toContain('cache');
    expect(dir).toContain(projectHash('/my-project'));
  });
});

// --- WorkspaceCache in-memory operations ---

describe('WorkspaceCache', () => {
  describe('symbols cache', () => {
    it('stores and retrieves symbols for a file', () => {
      const cache = new WorkspaceCache('/project');
      const symbols = [makeSymbol('foo'), makeSymbol('bar')];

      cache.setSymbols('/src/index.ts', symbols);

      expect(cache.getSymbols('/src/index.ts')).toEqual(symbols);
    });

    it('returns undefined for uncached file', () => {
      const cache = new WorkspaceCache('/project');
      expect(cache.getSymbols('/nonexistent.ts')).toBeUndefined();
    });

    it('overwrites existing symbols', () => {
      const cache = new WorkspaceCache('/project');
      cache.setSymbols('/a.ts', [makeSymbol('old')]);
      cache.setSymbols('/a.ts', [makeSymbol('new')]);

      expect(cache.getSymbols('/a.ts')).toEqual([makeSymbol('new')]);
    });

    it('clears symbols for a file', () => {
      const cache = new WorkspaceCache('/project');
      cache.setSymbols('/a.ts', [makeSymbol('foo')]);
      cache.clearSymbols('/a.ts');

      expect(cache.getSymbols('/a.ts')).toBeUndefined();
    });
  });

  describe('diagnostics cache', () => {
    it('stores and retrieves diagnostics for a file', () => {
      const cache = new WorkspaceCache('/project');
      const diags = [makeDiagnostic({ message: 'error' })];

      cache.setDiagnostics('/src/index.ts', diags);

      expect(cache.getDiagnostics('/src/index.ts')).toEqual(diags);
    });

    it('returns undefined for uncached file', () => {
      const cache = new WorkspaceCache('/project');
      expect(cache.getDiagnostics('/nonexistent.ts')).toBeUndefined();
    });

    it('clears diagnostics for a file', () => {
      const cache = new WorkspaceCache('/project');
      cache.setDiagnostics('/a.ts', [makeDiagnostic()]);
      cache.clearDiagnostics('/a.ts');

      expect(cache.getDiagnostics('/a.ts')).toBeUndefined();
    });

    it('getAllDiagnostics returns a copy of all diagnostics', () => {
      const cache = new WorkspaceCache('/project');
      cache.setDiagnostics('/a.ts', [makeDiagnostic({ message: 'a' })]);
      cache.setDiagnostics('/b.ts', [makeDiagnostic({ message: 'b' })]);

      const all = cache.getAllDiagnostics();
      expect(all.size).toBe(2);
      expect(all.get('/a.ts')).toEqual([makeDiagnostic({ message: 'a' })]);
      expect(all.get('/b.ts')).toEqual([makeDiagnostic({ message: 'b' })]);
    });
  });

  describe('file tracker integration', () => {
    it('exposes the file tracker', () => {
      const cache = new WorkspaceCache('/project');
      cache.fileTracker.track('/a.ts', 1000);

      expect(cache.fileTracker.get('/a.ts')).toEqual({
        path: '/a.ts',
        mtimeMs: 1000,
      });
    });

    it('getFilesToPrewarm returns tracked file paths', () => {
      const cache = new WorkspaceCache('/project');
      cache.fileTracker.track('/a.ts', 1000);
      cache.fileTracker.track('/b.ts', 2000);

      const files = cache.getFilesToPrewarm();
      expect(files).toContain('/a.ts');
      expect(files).toContain('/b.ts');
    });

    it('getFilesToPrewarm returns empty array when no files tracked', () => {
      const cache = new WorkspaceCache('/project');
      expect(cache.getFilesToPrewarm()).toEqual([]);
    });
  });

  describe('invalidateStale', () => {
    it('removes stale entries from symbols, diagnostics, and tracker', async () => {
      const cache = new WorkspaceCache('/project');
      cache.fileTracker.track('/fresh.ts', 1000);
      cache.fileTracker.track('/stale.ts', 1000);
      cache.setSymbols('/fresh.ts', [makeSymbol('keep')]);
      cache.setSymbols('/stale.ts', [makeSymbol('remove')]);
      cache.setDiagnostics('/fresh.ts', [makeDiagnostic({ message: 'keep' })]);
      cache.setDiagnostics('/stale.ts', [makeDiagnostic({ message: 'remove' })]);

      // Mock getStaleFiles on the tracker instance to avoid ESM module spying
      vi.spyOn(cache.fileTracker, 'getStaleFiles').mockResolvedValue(['/stale.ts']);

      const invalidated = await cache.invalidateStale();

      expect(invalidated).toEqual(['/stale.ts']);
      expect(cache.getSymbols('/fresh.ts')).toBeDefined();
      expect(cache.getSymbols('/stale.ts')).toBeUndefined();
      expect(cache.getDiagnostics('/fresh.ts')).toBeDefined();
      expect(cache.getDiagnostics('/stale.ts')).toBeUndefined();
      expect(cache.fileTracker.get('/fresh.ts')).toBeDefined();
      expect(cache.fileTracker.get('/stale.ts')).toBeUndefined();
    });

    it('returns empty array when nothing is stale', async () => {
      const cache = new WorkspaceCache('/project');
      cache.fileTracker.track('/fresh.ts', 1000);
      cache.setSymbols('/fresh.ts', [makeSymbol('keep')]);

      vi.spyOn(cache.fileTracker, 'getStaleFiles').mockResolvedValue([]);

      const invalidated = await cache.invalidateStale();
      expect(invalidated).toEqual([]);
      expect(cache.getSymbols('/fresh.ts')).toBeDefined();
    });
  });

  describe('snapshot', () => {
    it('returns full cache state', () => {
      const cache = new WorkspaceCache('/project');
      cache.fileTracker.track('/a.ts', 1000);
      cache.setSymbols('/a.ts', [makeSymbol('foo')]);
      cache.setDiagnostics('/a.ts', [makeDiagnostic({ message: 'err' })]);

      const snap = cache.snapshot();
      expect(snap.trackedFiles).toEqual([{ path: '/a.ts', mtimeMs: 1000 }]);
      expect(snap.symbols).toEqual({ '/a.ts': [makeSymbol('foo')] });
      expect(snap.diagnostics).toEqual({
        '/a.ts': [makeDiagnostic({ message: 'err' })],
      });
    });
  });
});

// --- Persistence tests using real filesystem ---

describe('WorkspaceCache persistence', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'claude-lsp-cache-test-'));
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  /**
   * Helper: create a WorkspaceCache that uses our temp dir instead of ~/.claude-lsp.
   * We achieve this by picking a project root whose hash maps to our temp dir.
   * Since we can't control the hash, we instead directly manipulate the cache's `dir`.
   */
  function createTestCache(): WorkspaceCache {
    const cache = new WorkspaceCache('/test-project');
    // Override the dir to use our temp directory
    Object.defineProperty(cache, 'dir', { value: tmpDir, writable: false });
    return cache;
  }

  function createTestCacheForLoad(): WorkspaceCache {
    const cache = new WorkspaceCache('/test-project');
    Object.defineProperty(cache, 'dir', { value: tmpDir, writable: false });
    return cache;
  }

  it('saves and loads tracked files', async () => {
    const original = createTestCache();
    original.fileTracker.track('/a.ts', 1000);
    original.fileTracker.track('/b.ts', 2000);
    await original.save();

    const restored = createTestCacheForLoad();
    const loaded = await restored.load();

    expect(loaded).toBe(true);
    expect(restored.fileTracker.size).toBe(2);
    expect(restored.fileTracker.get('/a.ts')!.mtimeMs).toBe(1000);
    expect(restored.fileTracker.get('/b.ts')!.mtimeMs).toBe(2000);
  });

  it('saves and loads document symbols', async () => {
    const original = createTestCache();
    original.setSymbols('/a.ts', [makeSymbol('foo'), makeSymbol('bar')]);
    await original.save();

    const restored = createTestCacheForLoad();
    await restored.load();

    expect(restored.getSymbols('/a.ts')).toEqual([
      makeSymbol('foo'),
      makeSymbol('bar'),
    ]);
  });

  it('saves and loads diagnostics', async () => {
    const original = createTestCache();
    const diags = [
      makeDiagnostic({ severity: 1, message: 'error here' }),
      makeDiagnostic({ severity: 2, message: 'warning here' }),
    ];
    original.setDiagnostics('/a.ts', diags);
    await original.save();

    const restored = createTestCacheForLoad();
    await restored.load();

    expect(restored.getDiagnostics('/a.ts')).toEqual(diags);
  });

  it('load returns false when no cache exists', async () => {
    const emptyTmp = await mkdtemp(join(tmpdir(), 'claude-lsp-empty-'));
    const cache = new WorkspaceCache('/test-project');
    Object.defineProperty(cache, 'dir', { value: join(emptyTmp, 'nonexistent'), writable: false });

    const loaded = await cache.load();
    expect(loaded).toBe(false);

    await rm(emptyTmp, { recursive: true, force: true });
  });

  it('clear removes all in-memory data and cache directory', async () => {
    const cache = createTestCache();
    cache.fileTracker.track('/a.ts', 1000);
    cache.setSymbols('/a.ts', [makeSymbol('foo')]);
    cache.setDiagnostics('/a.ts', [makeDiagnostic()]);
    await cache.save();

    await cache.clear();

    expect(cache.fileTracker.size).toBe(0);
    expect(cache.getSymbols('/a.ts')).toBeUndefined();
    expect(cache.getDiagnostics('/a.ts')).toBeUndefined();

    // Directory should be gone
    await expect(stat(tmpDir)).rejects.toThrow();
  });

  it('roundtrips a complete cache state', async () => {
    const original = createTestCache();
    original.fileTracker.track('/src/index.ts', 1000);
    original.fileTracker.track('/src/utils.ts', 2000);
    original.setSymbols('/src/index.ts', [makeSymbol('main')]);
    original.setSymbols('/src/utils.ts', [makeSymbol('helper')]);
    original.setDiagnostics('/src/index.ts', [
      makeDiagnostic({ message: 'unused import' }),
    ]);
    await original.save();

    const restored = createTestCacheForLoad();
    await restored.load();

    expect(restored.snapshot()).toEqual(original.snapshot());
  });
});
