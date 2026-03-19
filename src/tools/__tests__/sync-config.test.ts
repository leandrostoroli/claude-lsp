import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../config/resolver.js", () => ({
  syncConfig: vi.fn(),
}));

vi.mock("../../config/neovim-extractor.js", () => {
  class NeovimNotFoundError extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = "NeovimNotFoundError";
    }
  }
  class ExtractionError extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = "ExtractionError";
    }
  }
  return { NeovimNotFoundError, ExtractionError };
});

import { syncConfig } from "../../config/resolver.js";
import { NeovimNotFoundError, ExtractionError } from "../../config/neovim-extractor.js";
import { handleSyncConfig } from "../sync-config.js";

const mockSyncConfig = vi.mocked(syncConfig);

describe("handleSyncConfig", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns success with language list when sync succeeds", async () => {
    mockSyncConfig.mockResolvedValue({
      config: {
        servers: {
          typescript: { command: "tsserver" },
          python: { command: "pyright" },
        },
      },
      sources: ["defaults", "neovim-extracted"],
    });

    const result = await handleSyncConfig("/project");

    expect(result.success).toBe(true);
    expect(result.languages).toEqual(["typescript", "python"]);
    expect(result.sources).toEqual(["defaults", "neovim-extracted"]);
    expect(result.message).toContain("2 language server(s) configured");
    expect(result.message).toContain("typescript");
    expect(result.message).toContain("python");
  });

  it("returns success with empty languages when no servers found", async () => {
    mockSyncConfig.mockResolvedValue({
      config: { servers: {} },
      sources: ["defaults", "neovim-extracted"],
    });

    const result = await handleSyncConfig("/project");

    expect(result.success).toBe(true);
    expect(result.languages).toEqual([]);
    expect(result.message).toContain("No language servers found");
  });

  it("returns failure for NeovimNotFoundError", async () => {
    mockSyncConfig.mockRejectedValue(new NeovimNotFoundError("nvim not in PATH"));

    const result = await handleSyncConfig("/project");

    expect(result.success).toBe(false);
    expect(result.message).toContain("Neovim not found");
    expect(result.message).toContain("nvim not in PATH");
    expect(result.languages).toBeUndefined();
  });

  it("returns failure for ExtractionError", async () => {
    mockSyncConfig.mockRejectedValue(new ExtractionError("process timed out"));

    const result = await handleSyncConfig("/project");

    expect(result.success).toBe(false);
    expect(result.message).toContain("Extraction failed");
    expect(result.message).toContain("process timed out");
  });

  it("returns failure for unexpected errors", async () => {
    mockSyncConfig.mockRejectedValue(new Error("disk full"));

    const result = await handleSyncConfig("/project");

    expect(result.success).toBe(false);
    expect(result.message).toContain("Unexpected error");
    expect(result.message).toContain("disk full");
  });

  it("passes projectRoot to syncConfig", async () => {
    mockSyncConfig.mockResolvedValue({
      config: { servers: {} },
      sources: ["defaults"],
    });

    await handleSyncConfig("/my/project");

    expect(mockSyncConfig).toHaveBeenCalledWith("/my/project");
  });

  it("calls onSynced callback with resolved config on success", async () => {
    const resolvedConfig = {
      servers: {
        typescript: { command: "tsserver" },
      },
    };
    mockSyncConfig.mockResolvedValue({
      config: resolvedConfig,
      sources: ["defaults", "neovim-extracted"],
    });

    const onSynced = vi.fn();
    await handleSyncConfig("/project", onSynced);

    expect(onSynced).toHaveBeenCalledWith(resolvedConfig);
  });

  it("does not call onSynced callback on failure", async () => {
    mockSyncConfig.mockRejectedValue(new Error("something went wrong"));

    const onSynced = vi.fn();
    await handleSyncConfig("/project", onSynced);

    expect(onSynced).not.toHaveBeenCalled();
  });

  it("works without onSynced callback", async () => {
    mockSyncConfig.mockResolvedValue({
      config: { servers: {} },
      sources: ["defaults"],
    });

    // Should not throw when called without callback
    const result = await handleSyncConfig("/project");
    expect(result.success).toBe(true);
  });
});
