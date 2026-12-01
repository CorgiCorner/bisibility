import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBisibilityMcpServer, serverInstructions } from "./server";

const mocks = vi.hoisted(() => ({ deployment: vi.fn<() => string | null>() }));
vi.mock("./instructions-extension", () => ({ deploymentMcpInstructions: mocks.deployment }));

const core = /^bisibility MCP lets you inspect and manage SEO tracking projects/;

beforeEach(() => {
  mocks.deployment.mockReset();
});

describe("MCP server instructions", () => {
  it("keeps the core text alone when the deployment adds nothing", () => {
    for (const value of [null, "", "  "]) {
      mocks.deployment.mockReturnValue(value);
      expect(serverInstructions()).toMatch(core);
      expect(serverInstructions()).not.toContain("\n");
    }
  });

  it("appends the deployment text as its own paragraph", async () => {
    mocks.deployment.mockReturnValue(" Deployment fixture fact. ");
    const text = serverInstructions();
    expect(text).toMatch(core);
    expect(text.endsWith("\n\nDeployment fixture fact.")).toBe(true);

    const server = createBisibilityMcpServer({ authorization: "fixture" });
    const client = new Client({ name: "instructions-fixture", version: "1" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    await client.connect(clientSide);
    try {
      expect(client.getInstructions()).toBe(text);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
