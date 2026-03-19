import { describe, it, expect, vi, beforeEach } from "vitest";
import { execFile } from "node:child_process";
import type { ExecFileException } from "node:child_process";
import {
  extractNeovimLspConfig,
  NeovimNotFoundError,
  ExtractionError,
} from "../neovim-extractor.js";

vi.mock("node:child_process", () => ({
  execFile: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({
  access: vi.fn().mockResolvedValue(undefined),
}));

const mockExecFile = vi.mocked(execFile);

type ExecFileCallback = (
  error: ExecFileException | null,
  stdout: string,
  stderr: string,
) => void;

/** Helper to configure mockExecFile for sequential calls. */
function mockExecFileCalls(
  ...calls: Array<{
    error?: ExecFileException | null;
    stdout?: string;
    stderr?: string;
  }>
) {
  let callIndex = 0;
  mockExecFile.mockImplementation((...args: unknown[]) => {
    const callback = args[args.length - 1] as ExecFileCallback;
    const call = calls[callIndex] ?? calls[calls.length - 1];
    callIndex++;
    process.nextTick(() => {
      callback(call.error ?? null, call.stdout ?? "", call.stderr ?? "");
    });
    return undefined as never;
  });
}

describe("extractNeovimLspConfig", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts a single server config from Neovim output", async () => {
    const nvimOutput = JSON.stringify({
      servers: {
        typescript: {
          command: "typescript-language-server",
          args: ["--stdio"],
          filetypes: ["typescript", "typescriptreact"],
          rootPatterns: ["tsconfig.json", "package.json"],
        },
      },
    });

    mockExecFileCalls(
      // which nvim
      { stdout: "/usr/bin/nvim\n" },
      // nvim --headless -l extract-lsp.lua
      { stdout: nvimOutput },
    );

    const config = await extractNeovimLspConfig();

    expect(config.servers.typescript).toEqual({
      command: "typescript-language-server",
      args: ["--stdio"],
      filetypes: ["typescript", "typescriptreact"],
      rootPatterns: ["tsconfig.json", "package.json"],
    });
  });

  it("extracts multiple server configs", async () => {
    const nvimOutput = JSON.stringify({
      servers: {
        typescript: {
          command: "typescript-language-server",
          args: ["--stdio"],
        },
        python: {
          command: "pyright-langserver",
          args: ["--stdio"],
          filetypes: ["python"],
        },
        rust: {
          command: "rust-analyzer",
        },
      },
    });

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    const config = await extractNeovimLspConfig();

    expect(Object.keys(config.servers)).toEqual(["typescript", "python", "rust"]);
    expect(config.servers.typescript.command).toBe("typescript-language-server");
    expect(config.servers.python.command).toBe("pyright-langserver");
    expect(config.servers.rust.command).toBe("rust-analyzer");
  });

  it("handles server with initializationOptions", async () => {
    const nvimOutput = JSON.stringify({
      servers: {
        lua: {
          command: "lua-language-server",
          initializationOptions: {
            settings: { Lua: { diagnostics: { globals: ["vim"] } } },
          },
        },
      },
    });

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    const config = await extractNeovimLspConfig();

    expect(config.servers.lua.initializationOptions).toEqual({
      settings: { Lua: { diagnostics: { globals: ["vim"] } } },
    });
  });

  it("throws NeovimNotFoundError when nvim is not in PATH", async () => {
    const error = new Error("not found") as ExecFileException;
    error.code = "ENOENT";

    mockExecFileCalls({ error, stderr: "" });

    const err = await extractNeovimLspConfig().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NeovimNotFoundError);
    expect((err as Error).message).toMatch("not found in PATH");
  });

  it("throws ExtractionError when Neovim process fails", async () => {
    const processError = new Error("segfault") as ExecFileException;
    processError.code = 139;

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { error: processError, stderr: "Segmentation fault" },
    );

    const err = await extractNeovimLspConfig().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractionError);
    expect((err as Error).message).toMatch("Neovim process failed");
  });

  it("throws ExtractionError when Neovim times out", async () => {
    const timeoutError = new Error("timed out") as ExecFileException & { killed: boolean };
    timeoutError.killed = true;

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { error: timeoutError },
    );

    const err = await extractNeovimLspConfig().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractionError);
    expect((err as Error).message).toMatch("timed out");
  });

  it("throws ExtractionError when Neovim produces no output", async () => {
    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: "" },
    );

    const err = await extractNeovimLspConfig().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractionError);
    expect((err as Error).message).toMatch("no output");
  });

  it("throws ExtractionError when output is not valid JSON", async () => {
    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: "Error: something went wrong\nNot JSON" },
    );

    const err = await extractNeovimLspConfig().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractionError);
    expect((err as Error).message).toMatch("Failed to parse");
  });

  it("throws ExtractionError when Lua script reports lspconfig not available", async () => {
    const nvimOutput = JSON.stringify({
      error: "lspconfig not available",
      servers: {},
    });

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    const err = await extractNeovimLspConfig().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractionError);
    expect((err as Error).message).toMatch("lspconfig not available");
  });

  it("respects custom nvimPath option", async () => {
    const nvimOutput = JSON.stringify({
      servers: {
        typescript: { command: "typescript-language-server" },
      },
    });

    mockExecFileCalls(
      { stdout: "/opt/nvim/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    const config = await extractNeovimLspConfig({ nvimPath: "nvim-custom" });

    expect(config.servers.typescript.command).toBe("typescript-language-server");

    // First call should be `which nvim-custom`
    const whichCall = mockExecFile.mock.calls[0];
    expect(whichCall[0]).toBe("which");
    expect(whichCall[1]).toEqual(["nvim-custom"]);
  });

  it("respects custom timeout option", async () => {
    const nvimOutput = JSON.stringify({
      servers: { go: { command: "gopls" } },
    });

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    await extractNeovimLspConfig({ timeout: 5000 });

    // Second call (nvim) should have the custom timeout
    const nvimCall = mockExecFile.mock.calls[1];
    const options = nvimCall[2] as { timeout: number };
    expect(options.timeout).toBe(5000);
  });

  it("uses absolute nvimPath directly without which", async () => {
    const nvimOutput = JSON.stringify({
      servers: { go: { command: "gopls" } },
    });

    // First call is the nvim process directly (no which)
    mockExecFileCalls(
      { stdout: nvimOutput },
    );

    const { access: mockAccess } = await import("node:fs/promises");
    vi.mocked(mockAccess).mockResolvedValue(undefined);

    const config = await extractNeovimLspConfig({ nvimPath: "/usr/local/bin/nvim" });

    expect(config.servers.go.command).toBe("gopls");

    // First call should be the nvim process, not which
    const firstCall = mockExecFile.mock.calls[0];
    expect(firstCall[0]).toBe("/usr/local/bin/nvim");
  });

  it("throws NeovimNotFoundError for inaccessible absolute path", async () => {
    const { access: mockAccess } = await import("node:fs/promises");
    vi.mocked(mockAccess).mockRejectedValue(new Error("EACCES"));

    await expect(
      extractNeovimLspConfig({ nvimPath: "/nonexistent/nvim" })
    ).rejects.toThrow(NeovimNotFoundError);
  });

  it("passes the lua script path to nvim", async () => {
    const nvimOutput = JSON.stringify({
      servers: { go: { command: "gopls" } },
    });

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    await extractNeovimLspConfig();

    // Second call is the nvim invocation
    const nvimCall = mockExecFile.mock.calls[1];
    const args = nvimCall[1] as string[];
    expect(args).toContain("--headless");
    expect(args).toContain("-l");
    // The last arg should be the lua script path
    const luaScriptArg = args[args.indexOf("-l") + 1];
    expect(luaScriptArg).toMatch(/extract-lsp\.lua$/);
  });

  it("returns empty servers when Neovim has no LSP configured", async () => {
    const nvimOutput = JSON.stringify({ servers: {} });

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    // Empty servers object should fail validation (no servers defined)
    // but the config type allows an empty servers object
    const config = await extractNeovimLspConfig();
    expect(Object.keys(config.servers)).toHaveLength(0);
  });

  it("validates extracted config through standard validation", async () => {
    // Invalid structure: server without command
    const nvimOutput = JSON.stringify({
      servers: {
        typescript: { filetypes: ["typescript"] },
      },
    });

    mockExecFileCalls(
      { stdout: "/usr/bin/nvim\n" },
      { stdout: nvimOutput },
    );

    await expect(extractNeovimLspConfig()).rejects.toThrow(
      "must have a non-empty 'command' string"
    );
  });
});
