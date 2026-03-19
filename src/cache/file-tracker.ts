/**
 * Tracks which files have been opened during a session and monitors
 * file modification times for cache invalidation.
 */

import { stat } from 'node:fs/promises';

export interface TrackedFile {
  /** Absolute file path. */
  path: string;
  /** File modification time (ms since epoch) at time of tracking. */
  mtimeMs: number;
}

/**
 * Tracks opened files and their modification times.
 * Used to detect which files need cache invalidation on session restart.
 */
export class FileTracker {
  private readonly files = new Map<string, TrackedFile>();

  /** Record a file as opened, capturing its current mtime. */
  track(path: string, mtimeMs: number): void {
    this.files.set(path, { path, mtimeMs });
  }

  /** Remove a file from tracking. */
  untrack(path: string): void {
    this.files.delete(path);
  }

  /** Get tracking info for a specific file, or undefined if not tracked. */
  get(path: string): TrackedFile | undefined {
    return this.files.get(path);
  }

  /** Get all tracked files. */
  getAll(): TrackedFile[] {
    return Array.from(this.files.values());
  }

  /** Get all tracked file paths. */
  paths(): string[] {
    return Array.from(this.files.keys());
  }

  /** Number of tracked files. */
  get size(): number {
    return this.files.size;
  }

  /** Clear all tracked files. */
  clear(): void {
    this.files.clear();
  }

  /**
   * Check which tracked files have been modified since they were tracked.
   * Returns paths of files whose mtime has changed or that no longer exist.
   */
  async getStaleFiles(): Promise<string[]> {
    const stale: string[] = [];

    for (const [path, tracked] of this.files) {
      try {
        const stats = await stat(path);
        if (stats.mtimeMs !== tracked.mtimeMs) {
          stale.push(path);
        }
      } catch {
        // File no longer exists — treat as stale
        stale.push(path);
      }
    }

    return stale;
  }

  /** Serialize tracked files for persistence. */
  toJSON(): TrackedFile[] {
    return this.getAll();
  }

  /** Restore tracked files from serialized data. */
  static fromJSON(data: TrackedFile[]): FileTracker {
    const tracker = new FileTracker();
    for (const entry of data) {
      tracker.track(entry.path, entry.mtimeMs);
    }
    return tracker;
  }
}
