import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { writeFile, mkdir, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ClaudeLspConfig } from "../types.js";

// We test cache functions using a temp directory as the home dir.
// To make this work, we mock os.homedir() to return our temp dir.
import { vi } from "vitest";

vi.mock("node:os", async () => {
  const actual = await vi.importActual<typeof import("node:os")>("node:os");
  return {
    ...actual,
    homedir: vi.fn(),
  };
});

import { homedir } from "node:os";
import {
  getCacheDir,
  getCachePath,
  readCachedConfig,
  writeCachedConfig,
} from "../cache.js";

const mockHomedir = vi.mocked(homedir);

describe("config cache", () => {
  let testHome: string;

  beforeEach(async () => {
    testHome = join(tmpdir(), `claude-lsp-cache-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(testHome, { recursive: true });
    mockHomedir.mockReturnValue(testHome);
  });

  afterEach(async () => {
    await rm(testHome, { recursive: true, force: true });
  });

  describe("getCacheDir", () => {
    it("returns ~/.claude-lsp/", () => {
      expect(getCacheDir()).toBe(join(testHome, ".claude-lsp"));
    });
  });

  describe("getCachePath", () => {
    it("returns ~/.claude-lsp/config.json", () => {
      expect(getCachePath()).toBe(join(testHome, ".claude-lsp", "config.json"));
    });
  });

  describe("readCachedConfig", () => {
    it("returns null when no cache file exists", async () => {
      const result = await readCachedConfig();
      expect(result).toBeNull();
    });

    it("returns null for malformed JSON", async () => {
      const cacheDir = join(testHome, ".claude-lsp");
      await mkdir(cacheDir, { recursive: true });
      await writeFile(join(cacheDir, "config.json"), "not json {{");
      const result = await readCachedConfig();
      expect(result).toBeNull();
    });

    it("returns null when cached data has no cachedAt field", async () => {
      const cacheDir = join(testHome, ".claude-lsp");
      await mkdir(cacheDir, { recursive: true });
      await writeFile(
        join(cacheDir, "config.json"),
        JSON.stringify({ config: { servers: {} } }),
      );
      const result = await readCachedConfig();
      expect(result).toBeNull();
    });

    it("returns null when cached config is invalid", async () => {
      const cacheDir = join(testHome, ".claude-lsp");
      await mkdir(cacheDir, { recursive: true });
      await writeFile(
        join(cacheDir, "config.json"),
        JSON.stringify({ cachedAt: "2025-01-01T00:00:00Z", config: { servers: "bad" } }),
      );
      const result = await readCachedConfig();
      expect(result).toBeNull();
    });

    it("reads a valid cached config", async () => {
      const cacheDir = join(testHome, ".claude-lsp");
      await mkdir(cacheDir, { recursive: true });
      const cached = {
        cachedAt: "2025-01-01T00:00:00Z",
        config: {
          servers: {
            typescript: { command: "typescript-language-server", args: ["--stdio"] },
          },
        },
      };
      await writeFile(join(cacheDir, "config.json"), JSON.stringify(cached));

      const result = await readCachedConfig();
      expect(result).not.toBeNull();
      expect(result!.cachedAt).toBe("2025-01-01T00:00:00Z");
      expect(result!.config.servers.typescript.command).toBe("typescript-language-server");
    });
  });

  describe("writeCachedConfig", () => {
    it("creates ~/.claude-lsp/ directory and writes config", async () => {
      const config: ClaudeLspConfig = {
        servers: {
          python: { command: "pyright-langserver", args: ["--stdio"] },
        },
      };

      await writeCachedConfig(config);

      const content = await readFile(join(testHome, ".claude-lsp", "config.json"), "utf-8");
      const parsed = JSON.parse(content);
      expect(parsed.cachedAt).toBeDefined();
      expect(parsed.config.servers.python.command).toBe("pyright-langserver");
    });

    it("overwrites existing cache", async () => {
      const config1: ClaudeLspConfig = {
        servers: { go: { command: "gopls" } },
      };
      const config2: ClaudeLspConfig = {
        servers: { rust: { command: "rust-analyzer" } },
      };

      await writeCachedConfig(config1);
      await writeCachedConfig(config2);

      const result = await readCachedConfig();
      expect(result!.config.servers.rust).toBeDefined();
      expect(result!.config.servers.go).toBeUndefined();
    });

    it("round-trips through read", async () => {
      const config: ClaudeLspConfig = {
        servers: {
          typescript: {
            command: "typescript-language-server",
            args: ["--stdio"],
            filetypes: ["typescript", "typescriptreact"],
            rootPatterns: ["tsconfig.json"],
          },
        },
        aliases: { ts: "typescript" },
      };

      await writeCachedConfig(config);
      const result = await readCachedConfig();

      expect(result!.config.servers.typescript).toEqual(config.servers.typescript);
      expect(result!.config.aliases).toEqual(config.aliases);
    });
  });
});
