import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FileTracker } from '../file-tracker.js';

// Mock node:fs/promises for getStaleFiles tests
vi.mock('node:fs/promises', () => ({
  stat: vi.fn(),
}));

import { stat } from 'node:fs/promises';

const mockStat = vi.mocked(stat);

beforeEach(() => {
  vi.resetAllMocks();
});

describe('FileTracker', () => {
  describe('track / get / untrack', () => {
    it('tracks a file with its mtime', () => {
      const tracker = new FileTracker();
      tracker.track('/src/index.ts', 1000);

      const entry = tracker.get('/src/index.ts');
      expect(entry).toEqual({ path: '/src/index.ts', mtimeMs: 1000 });
    });

    it('returns undefined for untracked files', () => {
      const tracker = new FileTracker();
      expect(tracker.get('/nonexistent.ts')).toBeUndefined();
    });

    it('updates mtime when re-tracking same file', () => {
      const tracker = new FileTracker();
      tracker.track('/src/index.ts', 1000);
      tracker.track('/src/index.ts', 2000);

      expect(tracker.get('/src/index.ts')!.mtimeMs).toBe(2000);
    });

    it('untracks a file', () => {
      const tracker = new FileTracker();
      tracker.track('/src/index.ts', 1000);
      tracker.untrack('/src/index.ts');

      expect(tracker.get('/src/index.ts')).toBeUndefined();
      expect(tracker.size).toBe(0);
    });

    it('untracking a non-tracked file is a no-op', () => {
      const tracker = new FileTracker();
      tracker.untrack('/nonexistent.ts');
      expect(tracker.size).toBe(0);
    });
  });

  describe('getAll / paths / size', () => {
    it('returns all tracked files', () => {
      const tracker = new FileTracker();
      tracker.track('/a.ts', 100);
      tracker.track('/b.ts', 200);

      const all = tracker.getAll();
      expect(all).toHaveLength(2);
      expect(all).toContainEqual({ path: '/a.ts', mtimeMs: 100 });
      expect(all).toContainEqual({ path: '/b.ts', mtimeMs: 200 });
    });

    it('returns all tracked paths', () => {
      const tracker = new FileTracker();
      tracker.track('/a.ts', 100);
      tracker.track('/b.ts', 200);

      const paths = tracker.paths();
      expect(paths).toHaveLength(2);
      expect(paths).toContain('/a.ts');
      expect(paths).toContain('/b.ts');
    });

    it('reports correct size', () => {
      const tracker = new FileTracker();
      expect(tracker.size).toBe(0);

      tracker.track('/a.ts', 100);
      expect(tracker.size).toBe(1);

      tracker.track('/b.ts', 200);
      expect(tracker.size).toBe(2);
    });

    it('clear removes all entries', () => {
      const tracker = new FileTracker();
      tracker.track('/a.ts', 100);
      tracker.track('/b.ts', 200);
      tracker.clear();

      expect(tracker.size).toBe(0);
      expect(tracker.getAll()).toEqual([]);
    });
  });

  describe('getStaleFiles', () => {
    it('returns empty array when no files are tracked', async () => {
      const tracker = new FileTracker();
      const stale = await tracker.getStaleFiles();
      expect(stale).toEqual([]);
    });

    it('returns empty array when all files have matching mtimes', async () => {
      mockStat.mockResolvedValue({ mtimeMs: 1000 } as any);

      const tracker = new FileTracker();
      tracker.track('/a.ts', 1000);

      const stale = await tracker.getStaleFiles();
      expect(stale).toEqual([]);
    });

    it('detects files with changed mtimes', async () => {
      mockStat.mockResolvedValue({ mtimeMs: 2000 } as any);

      const tracker = new FileTracker();
      tracker.track('/a.ts', 1000);

      const stale = await tracker.getStaleFiles();
      expect(stale).toEqual(['/a.ts']);
    });

    it('treats missing files as stale', async () => {
      const error = new Error('ENOENT') as NodeJS.ErrnoException;
      error.code = 'ENOENT';
      mockStat.mockRejectedValue(error);

      const tracker = new FileTracker();
      tracker.track('/deleted.ts', 1000);

      const stale = await tracker.getStaleFiles();
      expect(stale).toEqual(['/deleted.ts']);
    });

    it('identifies stale and fresh files correctly', async () => {
      mockStat.mockImplementation(async (path) => {
        if (path === '/fresh.ts') return { mtimeMs: 1000 } as any;
        if (path === '/stale.ts') return { mtimeMs: 9999 } as any;
        throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      });

      const tracker = new FileTracker();
      tracker.track('/fresh.ts', 1000);
      tracker.track('/stale.ts', 1000);
      tracker.track('/gone.ts', 1000);

      const stale = await tracker.getStaleFiles();
      expect(stale).toContain('/stale.ts');
      expect(stale).toContain('/gone.ts');
      expect(stale).not.toContain('/fresh.ts');
    });
  });

  describe('serialization', () => {
    it('toJSON returns tracked files array', () => {
      const tracker = new FileTracker();
      tracker.track('/a.ts', 100);
      tracker.track('/b.ts', 200);

      const json = tracker.toJSON();
      expect(json).toHaveLength(2);
      expect(json).toContainEqual({ path: '/a.ts', mtimeMs: 100 });
      expect(json).toContainEqual({ path: '/b.ts', mtimeMs: 200 });
    });

    it('fromJSON restores tracker state', () => {
      const data = [
        { path: '/a.ts', mtimeMs: 100 },
        { path: '/b.ts', mtimeMs: 200 },
      ];

      const tracker = FileTracker.fromJSON(data);
      expect(tracker.size).toBe(2);
      expect(tracker.get('/a.ts')).toEqual({ path: '/a.ts', mtimeMs: 100 });
      expect(tracker.get('/b.ts')).toEqual({ path: '/b.ts', mtimeMs: 200 });
    });

    it('roundtrips through JSON serialization', () => {
      const original = new FileTracker();
      original.track('/x.ts', 500);
      original.track('/y.ts', 600);

      const restored = FileTracker.fromJSON(original.toJSON());
      expect(restored.getAll()).toEqual(original.getAll());
    });

    it('fromJSON handles empty array', () => {
      const tracker = FileTracker.fromJSON([]);
      expect(tracker.size).toBe(0);
    });
  });
});
