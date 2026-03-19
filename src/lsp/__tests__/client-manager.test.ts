import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ClaudeLspConfig } from '../../config/types.js';

// Mock the StdioLspClient before importing the module under test
const mockStart = vi.fn().mockResolvedValue(undefined);
const mockShutdown = vi.fn().mockResolvedValue(undefined);
const mockKill = vi.fn();
let mockIsInitialized = true;

vi.mock('../client.js', () => ({
  StdioLspClient: vi.fn().mockImplementation((opts: { language: string }) => ({
    language: opts.language,
    start: mockStart,
    shutdown: mockShutdown,
    kill: mockKill,
    isInitialized: () => mockIsInitialized,
  })),
}));

import { LspClientManager } from '../client-manager.js';
import { StdioLspClient } from '../client.js';

const testConfig: ClaudeLspConfig = {
  servers: {
    typescript: {
      command: 'typescript-language-server',
      args: ['--stdio'],
    },
    python: {
      command: 'pyright-langserver',
      args: ['--stdio'],
    },
  },
  aliases: {
    ts: 'typescript',
    js: 'typescript',
    py: 'python',
  },
};

describe('LspClientManager', () => {
  let manager: LspClientManager;

  beforeEach(() => {
    vi.clearAllMocks();
    mockIsInitialized = true;
    manager = new LspClientManager(testConfig, '/workspace');
  });

  afterEach(async () => {
    await manager.shutdownAll();
  });

  describe('getClient()', () => {
    it('creates and starts a client for a configured language', async () => {
      const client = await manager.getClient('typescript');

      expect(StdioLspClient).toHaveBeenCalledWith({
        config: testConfig.servers.typescript,
        language: 'typescript',
        workspaceRoot: '/workspace',
      });
      expect(mockStart).toHaveBeenCalled();
      expect(client.language).toBe('typescript');
    });

    it('resolves aliases to canonical language names', async () => {
      const client = await manager.getClient('ts');

      expect(StdioLspClient).toHaveBeenCalledWith(
        expect.objectContaining({ language: 'typescript' }),
      );
      expect(client.language).toBe('typescript');
    });

    it('reuses existing initialized client', async () => {
      const client1 = await manager.getClient('typescript');
      const client2 = await manager.getClient('typescript');

      expect(client1).toBe(client2);
      expect(StdioLspClient).toHaveBeenCalledTimes(1);
    });

    it('reuses client when accessed via alias', async () => {
      const client1 = await manager.getClient('typescript');
      const client2 = await manager.getClient('ts');

      expect(client1).toBe(client2);
      expect(StdioLspClient).toHaveBeenCalledTimes(1);
    });

    it('creates separate clients for different languages', async () => {
      await manager.getClient('typescript');
      await manager.getClient('python');

      expect(StdioLspClient).toHaveBeenCalledTimes(2);
    });

    it('throws for unconfigured language', async () => {
      await expect(manager.getClient('rust')).rejects.toThrow(
        "No LSP server configured for language 'rust'",
      );
    });

    it('includes available languages in error message', async () => {
      await expect(manager.getClient('rust')).rejects.toThrow(
        'Available: typescript, python',
      );
    });

    it('deduplicates concurrent requests for the same language', async () => {
      // Start two concurrent requests
      const [client1, client2] = await Promise.all([
        manager.getClient('typescript'),
        manager.getClient('typescript'),
      ]);

      expect(client1).toBe(client2);
      expect(StdioLspClient).toHaveBeenCalledTimes(1);
      expect(mockStart).toHaveBeenCalledTimes(1);
    });

    it('restarts client if previous one is no longer initialized', async () => {
      await manager.getClient('typescript');

      // Simulate client becoming uninitialized (e.g., server crashed)
      mockIsInitialized = false;
      await manager.getClient('typescript');

      expect(StdioLspClient).toHaveBeenCalledTimes(2);
    });
  });

  describe('getActiveLanguages()', () => {
    it('returns empty array when no clients started', () => {
      expect(manager.getActiveLanguages()).toEqual([]);
    });

    it('returns languages with active clients', async () => {
      await manager.getClient('typescript');
      await manager.getClient('python');

      const active = manager.getActiveLanguages();
      expect(active).toContain('typescript');
      expect(active).toContain('python');
      expect(active).toHaveLength(2);
    });
  });

  describe('hasClient()', () => {
    it('returns false for unstarted language', () => {
      expect(manager.hasClient('typescript')).toBe(false);
    });

    it('returns true for started language', async () => {
      await manager.getClient('typescript');
      expect(manager.hasClient('typescript')).toBe(true);
    });

    it('resolves aliases', async () => {
      await manager.getClient('typescript');
      expect(manager.hasClient('ts')).toBe(true);
    });
  });

  describe('updateConfig()', () => {
    it('updates the config used for future clients', async () => {
      const newConfig: ClaudeLspConfig = {
        servers: {
          rust: { command: 'rust-analyzer', args: [] },
        },
      };

      manager.updateConfig(newConfig);

      // Old language should now fail
      await expect(manager.getClient('typescript')).rejects.toThrow(
        "No LSP server configured for language 'typescript'",
      );

      // New language should work
      const client = await manager.getClient('rust');
      expect(client).toBeDefined();
    });
  });

  describe('shutdownAll()', () => {
    it('shuts down all active clients', async () => {
      await manager.getClient('typescript');
      await manager.getClient('python');

      await manager.shutdownAll();

      expect(mockShutdown).toHaveBeenCalledTimes(2);
    });

    it('force-kills clients that are still initialized after shutdown', async () => {
      await manager.getClient('typescript');

      // Simulate shutdown not fully completing (isInitialized still true)
      mockShutdown.mockResolvedValue(undefined);
      // isInitialized stays true — simulating a stubborn server

      await manager.shutdownAll();

      expect(mockKill).toHaveBeenCalled();
    });

    it('is safe to call with no active clients', async () => {
      await expect(manager.shutdownAll()).resolves.toBeUndefined();
    });

    it('clears the client registry', async () => {
      await manager.getClient('typescript');
      await manager.shutdownAll();

      expect(manager.getActiveLanguages()).toEqual([]);
    });

    it('handles shutdown errors gracefully', async () => {
      await manager.getClient('typescript');
      mockShutdown.mockRejectedValue(new Error('Shutdown failed'));

      // Should not throw
      await expect(manager.shutdownAll()).resolves.toBeUndefined();

      // Should still force-kill
      expect(mockKill).toHaveBeenCalled();
    });
  });

  describe('registerShutdownHandlers()', () => {
    it('registers process signal handlers', () => {
      const onSpy = vi.spyOn(process, 'on');
      const stdinOnSpy = vi.spyOn(process.stdin, 'on');

      manager.registerShutdownHandlers();

      expect(onSpy).toHaveBeenCalledWith('SIGTERM', expect.any(Function));
      expect(onSpy).toHaveBeenCalledWith('SIGINT', expect.any(Function));
      expect(stdinOnSpy).toHaveBeenCalledWith('close', expect.any(Function));

      onSpy.mockRestore();
      stdinOnSpy.mockRestore();
    });

    it('is idempotent — multiple calls register once', () => {
      const onSpy = vi.spyOn(process, 'on');

      manager.registerShutdownHandlers();
      manager.registerShutdownHandlers();

      // Count SIGTERM registrations by this call
      const sigtermCalls = onSpy.mock.calls.filter(([event]) => event === 'SIGTERM');
      expect(sigtermCalls).toHaveLength(1);

      onSpy.mockRestore();
    });
  });
});
