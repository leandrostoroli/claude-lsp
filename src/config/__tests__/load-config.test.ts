import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../loader.js";

describe("loadConfig", () => {
  let testDir: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `claude-lsp-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it("returns null when no config file exists", async () => {
    const result = await loadConfig(testDir);
    expect(result).toBeNull();
  });

  it("loads config from project root", async () => {
    const config = {
      servers: {
        typescript: { command: "typescript-language-server", args: ["--stdio"] },
      },
    };
    await writeFile(join(testDir, "claude-lsp.json"), JSON.stringify(config));

    const result = await loadConfig(testDir);
    expect(result).not.toBeNull();
    expect(result!.config.servers.typescript.command).toBe("typescript-language-server");
    expect(result!.path).toBe(join(testDir, "claude-lsp.json"));
  });

  it("throws on malformed JSON", async () => {
    await writeFile(join(testDir, "claude-lsp.json"), "not valid json {{{");
    await expect(loadConfig(testDir)).rejects.toThrow("Failed to parse");
  });

  it("throws on invalid config structure", async () => {
    await writeFile(join(testDir, "claude-lsp.json"), JSON.stringify({ servers: "bad" }));
    await expect(loadConfig(testDir)).rejects.toThrow("Config must have a 'servers' object");
  });

  it("loads config with aliases", async () => {
    const config = {
      servers: {
        typescript: { command: "typescript-language-server", args: ["--stdio"] },
      },
      aliases: { ts: "typescript", js: "typescript" },
    };
    await writeFile(join(testDir, "claude-lsp.json"), JSON.stringify(config));

    const result = await loadConfig(testDir);
    expect(result!.config.aliases).toEqual({ ts: "typescript", js: "typescript" });
  });
});
