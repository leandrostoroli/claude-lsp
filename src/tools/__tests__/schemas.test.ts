import { describe, it, expect } from "vitest";
import { TOOL_SCHEMAS, getToolSchema } from "../schemas.js";

describe("TOOL_SCHEMAS", () => {
  it("defines exactly 7 tools", () => {
    expect(TOOL_SCHEMAS).toHaveLength(7);
  });

  it("includes all expected tool names", () => {
    const names = TOOL_SCHEMAS.map((t) => t.name);
    expect(names).toEqual([
      "goto_definition",
      "find_references",
      "hover",
      "workspace_symbol",
      "document_symbols",
      "diagnostics",
      "sync_config",
    ]);
  });

  it("every tool has a non-empty description", () => {
    for (const schema of TOOL_SCHEMAS) {
      expect(schema.description.length).toBeGreaterThan(0);
    }
  });

  it("every tool has a valid input schema", () => {
    for (const schema of TOOL_SCHEMAS) {
      expect(schema.inputSchema.type).toBe("object");
      expect(schema.inputSchema.properties).toBeDefined();
      expect(Array.isArray(schema.inputSchema.required)).toBe(true);
    }
  });

  it("position-based tools require language, file, line, column", () => {
    const positionTools = ["goto_definition", "find_references", "hover"];
    for (const name of positionTools) {
      const schema = getToolSchema(name)!;
      expect(schema.inputSchema.required).toEqual([
        "language",
        "file",
        "line",
        "column",
      ]);
    }
  });

  it("workspace_symbol requires language and query", () => {
    const schema = getToolSchema("workspace_symbol")!;
    expect(schema.inputSchema.required).toEqual(["language", "query"]);
  });

  it("document_symbols requires language and file", () => {
    const schema = getToolSchema("document_symbols")!;
    expect(schema.inputSchema.required).toEqual(["language", "file"]);
  });

  it("diagnostics requires language, file is optional", () => {
    const schema = getToolSchema("diagnostics")!;
    expect(schema.inputSchema.required).toEqual(["language"]);
    expect(schema.inputSchema.properties).toHaveProperty("file");
  });

  it("sync_config has no required params", () => {
    const schema = getToolSchema("sync_config")!;
    expect(schema.inputSchema.required).toEqual([]);
  });
});

describe("getToolSchema", () => {
  it("returns the schema for a known tool", () => {
    const schema = getToolSchema("hover");
    expect(schema).toBeDefined();
    expect(schema!.name).toBe("hover");
  });

  it("returns undefined for an unknown tool", () => {
    expect(getToolSchema("nonexistent")).toBeUndefined();
  });
});
