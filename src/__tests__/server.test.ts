import { describe, it, expect, vi } from "vitest";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";

// Mock config resolution to avoid filesystem access in tests
vi.mock("../config/resolver.js", () => ({
  resolveConfig: async () => ({
    config: { servers: {} },
    sources: ["defaults"],
  }),
}));

import { createServer } from "../server.js";

describe("createServer", () => {
  it("returns a Server instance", async () => {
    const server = await createServer("/tmp/test-project");
    expect(server).toBeInstanceOf(Server);
  });

  it("can be called multiple times for independent instances", async () => {
    const server1 = await createServer("/tmp/test-project");
    const server2 = await createServer("/tmp/test-project");
    expect(server1).not.toBe(server2);
  });
});
