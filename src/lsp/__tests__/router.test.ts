import { describe, it, expect, vi } from 'vitest';
import { createRouter, LanguageRouterImpl } from '../router.js';
import type { LspClientManager } from '../client-manager.js';
import type { LspClient } from '../types.js';
import type { ClaudeLspConfig } from '../../config/types.js';

function createMockClient(): LspClient {
  return {
    gotoDefinition: vi.fn(),
    findReferences: vi.fn(),
    hover: vi.fn(),
    workspaceSymbol: vi.fn(),
    documentSymbols: vi.fn(),
    diagnostics: vi.fn(),
  };
}

function createMockManager(
  clientsByLanguage: Record<string, LspClient> = {},
): LspClientManager {
  return {
    getClient: vi.fn().mockImplementation(async (lang: string) => {
      const client = clientsByLanguage[lang];
      if (!client) {
        throw new Error(
          `No LSP server configured for language '${lang}'.`,
        );
      }
      return client;
    }),
    getActiveLanguages: vi.fn().mockReturnValue([]),
    hasClient: vi.fn().mockReturnValue(false),
    updateConfig: vi.fn(),
    registerShutdownHandlers: vi.fn(),
    shutdownAll: vi.fn(),
  } as unknown as LspClientManager;
}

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
    py: 'python',
  },
};

describe('createRouter', () => {
  it('returns an object implementing LanguageRouter', () => {
    const manager = createMockManager();
    const router = createRouter(manager, testConfig);

    expect(router).toHaveProperty('getClient');
    expect(typeof router.getClient).toBe('function');
  });

  it('returns a LanguageRouterImpl instance', () => {
    const manager = createMockManager();
    const router = createRouter(manager, testConfig);

    expect(router).toBeInstanceOf(LanguageRouterImpl);
  });
});

describe('LanguageRouterImpl', () => {
  describe('getClient()', () => {
    it('delegates to the manager with the canonical language', async () => {
      const mockClient = createMockClient();
      const manager = createMockManager({ typescript: mockClient });
      const router = new LanguageRouterImpl(manager, testConfig);

      const client = await router.getClient('typescript');

      expect(client).toBe(mockClient);
      expect(manager.getClient).toHaveBeenCalledWith('typescript');
    });

    it('resolves config aliases before delegating', async () => {
      const mockClient = createMockClient();
      const manager = createMockManager({ typescript: mockClient });
      const router = new LanguageRouterImpl(manager, testConfig);

      const client = await router.getClient('ts');

      expect(client).toBe(mockClient);
      expect(manager.getClient).toHaveBeenCalledWith('typescript');
    });

    it('resolves default aliases', async () => {
      const mockClient = createMockClient();
      const manager = createMockManager({ rust: mockClient });
      const config: ClaudeLspConfig = {
        servers: { rust: { command: 'rust-analyzer', args: [] } },
      };
      const router = new LanguageRouterImpl(manager, config);

      const client = await router.getClient('rs');

      expect(client).toBe(mockClient);
      expect(manager.getClient).toHaveBeenCalledWith('rust');
    });

    it('config aliases override default aliases', async () => {
      const mockClient = createMockClient();
      const manager = createMockManager({ custom_rust: mockClient });
      const config: ClaudeLspConfig = {
        servers: { custom_rust: { command: 'custom-rs', args: [] } },
        aliases: { rs: 'custom_rust' },
      };
      const router = new LanguageRouterImpl(manager, config);

      const client = await router.getClient('rs');

      expect(client).toBe(mockClient);
      expect(manager.getClient).toHaveBeenCalledWith('custom_rust');
    });

    it('normalizes language to lowercase', async () => {
      const mockClient = createMockClient();
      const manager = createMockManager({ typescript: mockClient });
      const router = new LanguageRouterImpl(manager, testConfig);

      const client = await router.getClient('TypeScript');

      expect(client).toBe(mockClient);
      expect(manager.getClient).toHaveBeenCalledWith('typescript');
    });

    it('trims whitespace from language', async () => {
      const mockClient = createMockClient();
      const manager = createMockManager({ typescript: mockClient });
      const router = new LanguageRouterImpl(manager, testConfig);

      const client = await router.getClient('  typescript  ');

      expect(client).toBe(mockClient);
      expect(manager.getClient).toHaveBeenCalledWith('typescript');
    });

    it('throws for empty language string', async () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      await expect(router.getClient('')).rejects.toThrow(
        'Language identifier cannot be empty',
      );
    });

    it('throws for whitespace-only language string', async () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      await expect(router.getClient('   ')).rejects.toThrow(
        'Language identifier cannot be empty',
      );
    });

    it('includes configured languages in empty-language error', async () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      await expect(router.getClient('')).rejects.toThrow(
        'Configured languages: typescript, python',
      );
    });

    it('throws with clear error for unconfigured language', async () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      await expect(router.getClient('ruby')).rejects.toThrow(
        "No LSP server configured for language 'ruby'",
      );
    });

    it('includes configured languages in unconfigured-language error', async () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      await expect(router.getClient('ruby')).rejects.toThrow(
        'Configured languages: typescript, python',
      );
    });

    it('includes alias info in error when alias was resolved', async () => {
      const manager = createMockManager();
      const config: ClaudeLspConfig = {
        servers: {},
        aliases: { foo: 'bar' },
      };
      const router = new LanguageRouterImpl(manager, config);

      await expect(router.getClient('foo')).rejects.toThrow(
        "resolved from alias 'foo'",
      );
    });

    it('shows "none" when no languages are configured', async () => {
      const manager = createMockManager();
      const config: ClaudeLspConfig = { servers: {} };
      const router = new LanguageRouterImpl(manager, config);

      await expect(router.getClient('typescript')).rejects.toThrow(
        'Configured languages: none',
      );
    });
  });

  describe('resolveAlias()', () => {
    it('returns canonical name for a known alias', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.resolveAlias('ts')).toBe('typescript');
      expect(router.resolveAlias('py')).toBe('python');
    });

    it('returns the input unchanged if not an alias', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.resolveAlias('typescript')).toBe('typescript');
      expect(router.resolveAlias('unknown')).toBe('unknown');
    });

    it('resolves default aliases', () => {
      const manager = createMockManager();
      const config: ClaudeLspConfig = { servers: {} };
      const router = new LanguageRouterImpl(manager, config);

      expect(router.resolveAlias('rs')).toBe('rust');
      expect(router.resolveAlias('rb')).toBe('ruby');
      expect(router.resolveAlias('js')).toBe('javascript');
    });
  });

  describe('getConfiguredLanguages()', () => {
    it('returns the list of server keys', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.getConfiguredLanguages()).toEqual(['typescript', 'python']);
    });

    it('returns a copy (not a reference)', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      const languages = router.getConfiguredLanguages();
      languages.push('rust');

      expect(router.getConfiguredLanguages()).toEqual(['typescript', 'python']);
    });

    it('returns empty array when no servers configured', () => {
      const manager = createMockManager();
      const config: ClaudeLspConfig = { servers: {} };
      const router = new LanguageRouterImpl(manager, config);

      expect(router.getConfiguredLanguages()).toEqual([]);
    });
  });

  describe('getAliases()', () => {
    it('includes default and config aliases', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      const aliases = router.getAliases();
      // Config aliases
      expect(aliases.ts).toBe('typescript');
      expect(aliases.py).toBe('python');
      // Default aliases
      expect(aliases.rs).toBe('rust');
      expect(aliases.rb).toBe('ruby');
    });

    it('returns a copy (not a reference)', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      const aliases = router.getAliases();
      aliases.custom = 'custom_lang';

      expect(router.getAliases()).not.toHaveProperty('custom');
    });
  });

  describe('isLanguageSupported()', () => {
    it('returns true for configured languages', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.isLanguageSupported('typescript')).toBe(true);
      expect(router.isLanguageSupported('python')).toBe(true);
    });

    it('returns true for aliases of configured languages', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.isLanguageSupported('ts')).toBe(true);
      expect(router.isLanguageSupported('py')).toBe(true);
    });

    it('returns false for unconfigured languages', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.isLanguageSupported('ruby')).toBe(false);
      expect(router.isLanguageSupported('go')).toBe(false);
    });

    it('normalizes case and whitespace', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.isLanguageSupported('TypeScript')).toBe(true);
      expect(router.isLanguageSupported('  python  ')).toBe(true);
    });
  });

  describe('updateConfig()', () => {
    it('updates configured languages', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      expect(router.getConfiguredLanguages()).toEqual(['typescript', 'python']);

      router.updateConfig({
        servers: {
          rust: { command: 'rust-analyzer', args: [] },
        },
      });

      expect(router.getConfiguredLanguages()).toEqual(['rust']);
    });

    it('updates aliases', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      router.updateConfig({
        servers: {},
        aliases: { custom: 'custom_lang' },
      });

      expect(router.resolveAlias('custom')).toBe('custom_lang');
    });

    it('propagates config to the manager', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      const newConfig: ClaudeLspConfig = {
        servers: { rust: { command: 'rust-analyzer', args: [] } },
      };
      router.updateConfig(newConfig);

      expect(manager.updateConfig).toHaveBeenCalledWith(newConfig);
    });

    it('preserves default aliases when config has no aliases', () => {
      const manager = createMockManager();
      const router = new LanguageRouterImpl(manager, testConfig);

      router.updateConfig({ servers: {} });

      // Default aliases should still work
      expect(router.resolveAlias('rs')).toBe('rust');
    });
  });
});
