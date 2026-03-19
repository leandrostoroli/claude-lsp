import { describe, it, expect } from "vitest";
import { validateConfig } from "../loader.js";

describe("validateConfig", () => {
  it("accepts a minimal valid config", () => {
    const result = validateConfig({
      servers: {
        typescript: { command: "typescript-language-server" },
      },
    });
    expect(result.servers.typescript.command).toBe("typescript-language-server");
    expect(result.aliases).toBeUndefined();
  });

  it("accepts a full config with all fields", () => {
    const result = validateConfig({
      servers: {
        python: {
          command: "pyright-langserver",
          args: ["--stdio"],
          filetypes: ["python"],
          rootPatterns: ["pyproject.toml", "setup.py"],
          initializationOptions: { pythonPath: "/usr/bin/python3" },
          env: { VIRTUAL_ENV: "/home/user/.venv" },
        },
      },
      aliases: { py: "python" },
    });
    expect(result.servers.python.command).toBe("pyright-langserver");
    expect(result.servers.python.args).toEqual(["--stdio"]);
    expect(result.servers.python.filetypes).toEqual(["python"]);
    expect(result.servers.python.rootPatterns).toEqual(["pyproject.toml", "setup.py"]);
    expect(result.servers.python.initializationOptions).toEqual({ pythonPath: "/usr/bin/python3" });
    expect(result.servers.python.env).toEqual({ VIRTUAL_ENV: "/home/user/.venv" });
    expect(result.aliases).toEqual({ py: "python" });
  });

  it("accepts multiple servers", () => {
    const result = validateConfig({
      servers: {
        typescript: { command: "typescript-language-server", args: ["--stdio"] },
        rust: { command: "rust-analyzer" },
        python: { command: "pyright-langserver", args: ["--stdio"] },
      },
    });
    expect(Object.keys(result.servers)).toEqual(["typescript", "rust", "python"]);
  });

  it("rejects non-object input", () => {
    expect(() => validateConfig("string")).toThrow("Config must be a JSON object");
    expect(() => validateConfig(null)).toThrow("Config must be a JSON object");
    expect(() => validateConfig(42)).toThrow("Config must be a JSON object");
  });

  it("rejects config without servers", () => {
    expect(() => validateConfig({})).toThrow("Config must have a 'servers' object");
    expect(() => validateConfig({ servers: "not-an-object" })).toThrow("Config must have a 'servers' object");
  });

  it("rejects server config that is not an object", () => {
    expect(() => validateConfig({ servers: { ts: "bad" } })).toThrow(
      "Server config for 'ts' must be an object"
    );
  });

  it("rejects server config without command", () => {
    expect(() => validateConfig({ servers: { ts: {} } })).toThrow(
      "Server config for 'ts' must have a non-empty 'command' string"
    );
  });

  it("rejects server config with empty command", () => {
    expect(() => validateConfig({ servers: { ts: { command: "" } } })).toThrow(
      "Server config for 'ts' must have a non-empty 'command' string"
    );
  });

  it("rejects invalid args type", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc", args: "bad" } } })
    ).toThrow("'args' must be an array of strings");
  });

  it("rejects args with non-string elements", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc", args: [1] } } })
    ).toThrow("'args' must be an array of strings");
  });

  it("rejects invalid filetypes type", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc", filetypes: "bad" } } })
    ).toThrow("'filetypes' must be an array of strings");
  });

  it("rejects invalid rootPatterns type", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc", rootPatterns: 123 } } })
    ).toThrow("'rootPatterns' must be an array of strings");
  });

  it("rejects invalid initializationOptions type", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc", initializationOptions: "bad" } } })
    ).toThrow("'initializationOptions' must be an object");
  });

  it("rejects invalid env type", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc", env: "bad" } } })
    ).toThrow("'env' must be an object");
  });

  it("rejects env with non-string values", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc", env: { FOO: 123 } } } })
    ).toThrow("env['FOO'] must be a string");
  });

  it("rejects invalid aliases type", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc" } }, aliases: "bad" })
    ).toThrow("'aliases' must be an object");
  });

  it("rejects aliases with non-string values", () => {
    expect(() =>
      validateConfig({ servers: { ts: { command: "tsc" } }, aliases: { t: 123 } })
    ).toThrow("Alias 't' must map to a string language identifier");
  });

  it("ignores $schema field in config", () => {
    const result = validateConfig({
      $schema: "./claude-lsp.schema.json",
      servers: {
        typescript: { command: "typescript-language-server" },
      },
    });
    expect(result.servers.typescript.command).toBe("typescript-language-server");
  });
});
