import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ClaudeLspConfig } from "../types.js";

// Mock os.homedir so cache reads/writes go to temp dir
vi.mock("node:os", async () => {
  const actual = await vi.importActual<typeof import("node:os")>("node:os");
  return {
    ...actual,
    homedir: vi.fn(),
  };
});

// Mock neovim-extractor to avoid running real nvim
vi.mock("../neovim-extractor.js", () => ({
  extractNeovimLspConfig: vi.fn(),
  NeovimNotFoundError: class extends Error { name = "NeovimNotFoundError"; },
  ExtractionError: class extends Error { name = "ExtractionError"; },
}));

import { homedir } from "node:os";
import { extractNeovimLspConfig } from "../neovim-extractor.js";
import { mergeConfigs, resolveConfig, syncConfig } from "../resolver.js";
import { writeCachedConfig, readCachedConfig } from "../cache.js";

const mockHomedir = vi.mocked(homedir);
const mockExtract = vi.mocked(extractNeovimLspConfig);

describe("mergeConfigs", () => {
  it("merges two empty configs", () => {
    const result = mergeConfigs({ servers: {} }, { servers: {} });
    expect(result.servers).toEqual({});
    expect(result.aliases).toBeUndefined();
  });

  it("adds servers from override that are not in base", () => {
    const base: ClaudeLspConfig = {
      servers: { typescript: { command: "tsserver" } },
    };
    const override: ClaudeLspConfig = {
      servers: { python: { command: "pyright" } },
    };

    const result = mergeConfigs(base, override);

    expect(result.servers.typescript.command).toBe("tsserver");
    expect(result.servers.python.command).toBe("pyright");
  });

  it("overrides server fields per-language", () => {
    const base: ClaudeLspConfig = {
      servers: {
        typescript: {
          command: "tsserver",
          args: ["--stdio"],
          filetypes: ["typescript"],
        },
      },
    };
    const override: ClaudeLspConfig = {
      servers: {
        typescript: {
          command: "typescript-language-server",
          args: ["--stdio", "--log-level=4"],
        },
      },
    };

    const result = mergeConfigs(base, override);

    expect(result.servers.typescript.command).toBe("typescript-language-server");
    expect(result.servers.typescript.args).toEqual(["--stdio", "--log-level=4"]);
    // filetypes from base is not carried over because override replaces the whole server object properties
    // The spread means properties from override win, but base properties not in override remain
    expect(result.servers.typescript.filetypes).toEqual(["typescript"]);
  });

  it("preserves base server fields not present in override", () => {
    const base: ClaudeLspConfig = {
      servers: {
        typescript: {
          command: "tsserver",
          rootPatterns: ["tsconfig.json"],
          env: { NODE_ENV: "development" },
        },
      },
    };
    const override: ClaudeLspConfig = {
      servers: {
        typescript: {
          command: "typescript-language-server",
        },
      },
    };

    const result = mergeConfigs(base, override);

    expect(result.servers.typescript.command).toBe("typescript-language-server");
    expect(result.servers.typescript.rootPatterns).toEqual(["tsconfig.json"]);
    expect(result.servers.typescript.env).toEqual({ NODE_ENV: "development" });
  });

  it("merges aliases from both configs", () => {
    const base: ClaudeLspConfig = {
      servers: {},
      aliases: { ts: "typescript" },
    };
    const override: ClaudeLspConfig = {
      servers: {},
      aliases: { py: "python" },
    };

    const result = mergeConfigs(base, override);

    expect(result.aliases).toEqual({ ts: "typescript", py: "python" });
  });

  it("override aliases replace base aliases for the same key", () => {
    const base: ClaudeLspConfig = {
      servers: {},
      aliases: { js: "typescript" },
    };
    const override: ClaudeLspConfig = {
      servers: {},
      aliases: { js: "javascript" },
    };

    const result = mergeConfigs(base, override);

    expect(result.aliases).toEqual({ js: "javascript" });
  });

  it("produces aliases when only base has them", () => {
    const base: ClaudeLspConfig = {
      servers: {},
      aliases: { ts: "typescript" },
    };
    const override: ClaudeLspConfig = {
      servers: {},
    };

    const result = mergeConfigs(base, override);

    expect(result.aliases).toEqual({ ts: "typescript" });
  });

  it("produces aliases when only override has them", () => {
    const base: ClaudeLspConfig = {
      servers: {},
    };
    const override: ClaudeLspConfig = {
      servers: {},
      aliases: { py: "python" },
    };

    const result = mergeConfigs(base, override);

    expect(result.aliases).toEqual({ py: "python" });
  });
});

describe("resolveConfig", () => {
  let testHome: string;
  let testProject: string;

  beforeEach(async () => {
    testHome = join(tmpdir(), `claude-lsp-resolve-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    testProject = join(testHome, "project");
    await mkdir(testProject, { recursive: true });
    mockHomedir.mockReturnValue(testHome);
    vi.clearAllMocks();
    mockHomedir.mockReturnValue(testHome);
  });

  afterEach(async () => {
    await rm(testHome, { recursive: true, force: true });
  });

  it("returns defaults when no cache or user config exists", async () => {
    const result = await resolveConfig(testProject);

    expect(result.config.servers).toEqual({});
    expect(result.sources).toEqual(["defaults"]);
  });

  it("includes neovim-extracted from cache", async () => {
    await writeCachedConfig({
      servers: {
        typescript: { command: "tsserver", args: ["--stdio"] },
      },
    });

    const result = await resolveConfig(testProject);

    expect(result.config.servers.typescript.command).toBe("tsserver");
    expect(result.sources).toContain("neovim-extracted");
  });

  it("includes user-override from project root", async () => {
    const userConfig = {
      servers: {
        python: { command: "pyright", args: ["--stdio"] },
      },
    };
    await writeFile(join(testProject, "claude-lsp.json"), JSON.stringify(userConfig));

    const result = await resolveConfig(testProject);

    expect(result.config.servers.python.command).toBe("pyright");
    expect(result.sources).toContain("user-override");
  });

  it("user overrides take precedence over neovim-extracted", async () => {
    // Cache: tsserver
    await writeCachedConfig({
      servers: {
        typescript: { command: "tsserver", args: ["--stdio"], filetypes: ["typescript"] },
      },
    });

    // User override: different command
    const userConfig = {
      servers: {
        typescript: { command: "typescript-language-server" },
      },
    };
    await writeFile(join(testProject, "claude-lsp.json"), JSON.stringify(userConfig));

    const result = await resolveConfig(testProject);

    // User override wins for command
    expect(result.config.servers.typescript.command).toBe("typescript-language-server");
    // But neovim-extracted fields not overridden are preserved
    expect(result.config.servers.typescript.filetypes).toEqual(["typescript"]);
    expect(result.sources).toEqual(["defaults", "neovim-extracted", "user-override"]);
  });

  it("merges servers from all layers", async () => {
    await writeCachedConfig({
      servers: {
        typescript: { command: "tsserver" },
      },
    });

    const userConfig = {
      servers: {
        python: { command: "pyright" },
      },
    };
    await writeFile(join(testProject, "claude-lsp.json"), JSON.stringify(userConfig));

    const result = await resolveConfig(testProject);

    expect(Object.keys(result.config.servers)).toContain("typescript");
    expect(Object.keys(result.config.servers)).toContain("python");
  });
});

describe("syncConfig", () => {
  let testHome: string;
  let testProject: string;

  beforeEach(async () => {
    testHome = join(tmpdir(), `claude-lsp-sync-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    testProject = join(testHome, "project");
    await mkdir(testProject, { recursive: true });
    mockHomedir.mockReturnValue(testHome);
    vi.clearAllMocks();
    mockHomedir.mockReturnValue(testHome);
  });

  afterEach(async () => {
    await rm(testHome, { recursive: true, force: true });
  });

  it("extracts from neovim, caches, and resolves", async () => {
    const extracted: ClaudeLspConfig = {
      servers: {
        typescript: { command: "tsserver", args: ["--stdio"] },
        python: { command: "pyright" },
      },
    };
    mockExtract.mockResolvedValue(extracted);

    const result = await syncConfig(testProject);

    // Extraction was called
    expect(mockExtract).toHaveBeenCalledOnce();

    // Config was cached
    const cached = await readCachedConfig();
    expect(cached).not.toBeNull();
    expect(cached!.config.servers.typescript.command).toBe("tsserver");

    // Resolved includes neovim-extracted
    expect(result.sources).toContain("neovim-extracted");
    expect(result.config.servers.typescript.command).toBe("tsserver");
    expect(result.config.servers.python.command).toBe("pyright");
  });

  it("passes extractor options through", async () => {
    mockExtract.mockResolvedValue({ servers: {} });

    await syncConfig(testProject, { timeout: 5000, nvimPath: "/custom/nvim" });

    expect(mockExtract).toHaveBeenCalledWith({ timeout: 5000, nvimPath: "/custom/nvim" });
  });

  it("user overrides still apply after sync", async () => {
    mockExtract.mockResolvedValue({
      servers: {
        typescript: { command: "tsserver" },
      },
    });

    const userConfig = {
      servers: {
        typescript: { command: "typescript-language-server" },
      },
    };
    await writeFile(join(testProject, "claude-lsp.json"), JSON.stringify(userConfig));

    const result = await syncConfig(testProject);

    // User override wins
    expect(result.config.servers.typescript.command).toBe("typescript-language-server");
  });

  it("propagates extraction errors", async () => {
    mockExtract.mockRejectedValue(new Error("nvim not found"));

    await expect(syncConfig(testProject)).rejects.toThrow("nvim not found");
  });
});
