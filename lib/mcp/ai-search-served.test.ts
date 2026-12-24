import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { beforeEach, expect, it, vi } from "vitest";
import { aiSearchPerformanceTool } from "./ai-search-contract";
import { createBisibilityMcpServer } from "./server";

const projectId = "prj_a00000000000000000000000";
const state = vi.hoisted(() => ({ live: vi.fn() }));

vi.mock("@/lib/domain-verification/feature", () => ({
  domainVerificationEnabled: async () => false,
}));
vi.mock("@/lib/search-insights/queries/property-scope", () => ({
  readSearchInsightsPropertyScope: async () => ({
    connection: { status: "connected" },
    selection: { property: "sc-domain:example.com", view: "active" },
    matchesRequested: true,
  }),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    searchAnalyticsSyncPartition: {
      groupBy: async () => [{ dimensions: "date", _max: { date: new Date("2026-05-18") } }],
      findMany: async () => [{ dimensions: "date", date: new Date("2026-05-18") }],
    },
    searchAnalyticsAiDaily: {
      findMany: async () => [{ date: new Date("2026-05-18"), clicks: 6, impressions: 12 }],
    },
  },
}));
vi.mock("@/lib/search-insights/queries/ai-search-live", () => ({
  readAiSearchLiveBreakdown: state.live,
}));
vi.mock("@/lib/api/auth", async (original) => ({
  ...(await original<typeof import("@/lib/api/auth")>()),
  authenticateBearer: async () => ({
    kind: "project_key",
    creatorRole: "owner",
    apiKey: { id: "key", projectId: "project", scopes: ["read"] },
    project: { id: "project", publicId: "prj_a00000000000000000000000", name: "Example" },
  }),
}));
vi.mock("@/lib/api/ratelimit", () => ({
  checkRateLimit: async () => ({ headers: new Headers(), success: true }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  state.live.mockResolvedValue({
    status: "ready",
    fetchedAt: "2026-05-25T00:00:00.000Z",
    rows: [{ key: "MOBILE", clicks: 6, impressions: 12, ctr: 0.5 }],
  });
});

async function rpc(method: "tools/list" | "tools/call", params: object = {}) {
  const server = createBisibilityMcpServer({ authorization: "Bearer bsb_key_test_example" });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(
      new Request("https://example.com/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
    expect(response.status).toBe(200);
    return await response.json();
  } finally {
    await server.close();
  }
}

it("lists the read-only tool with the hosted inputs and outputs", async () => {
  const body = await rpc("tools/list");
  const served = body.result.tools.filter(
    (tool: { name: string }) => tool.name === aiSearchPerformanceTool.name,
  );
  expect(served).toHaveLength(1);
  const { annotations, inputSchema, outputSchema } = served[0];
  expect(annotations).toEqual(aiSearchPerformanceTool.annotations);
  expect(Object.keys(inputSchema.properties).sort()).toEqual(
    Object.keys(aiSearchPerformanceTool.inputSchema.properties).sort(),
  );
  expect([...outputSchema.required].sort()).toEqual(
    [...aiSearchPerformanceTool.outputSchema.required].sort(),
  );
});

it.each(["web", "webMultimodal", "discover"])(
  "serves the live %s response through the API and hosted JSON-RPC",
  async (searchType) => {
    const body = await rpc("tools/call", {
      name: aiSearchPerformanceTool.name,
      arguments: {
        project_id: projectId,
        start_date: "2026-05-18",
        end_date: "2026-05-18",
        search_type: searchType,
        dimension: "device",
        limit: 1,
        offset: 0,
      },
    });
    expect(body.result.isError).not.toBe(true);
    expect(body.result.structuredContent).toEqual({
      property: "sc-domain:example.com",
      search_type: searchType,
      dimension: "device",
      start_date: "2026-05-18",
      end_date: "2026-05-18",
      source: "live",
      rows: [{ key: "MOBILE", clicks: 6, impressions: 12, ctr: 0.5 }],
      totals: { clicks: 6, impressions: 12, ctr: 0.5 },
      coverage: { data_through: "2026-05-18", history_floor: "2026-05-18", fully_covered: true },
      result: { next_offset: null, row_cap: 1, rows_returned: 1 },
    });
    expect(state.live).toHaveBeenCalledExactlyOnceWith({
      projectId: "project",
      property: "sc-domain:example.com",
      searchType,
      dimension: "device",
      signal: expect.any(AbortSignal),
      window: { start: "2026-05-18", end: "2026-05-18" },
    });
  },
);

it("uses the hosted tool error envelope and the same project scoping", async () => {
  const body = await rpc("tools/call", {
    name: aiSearchPerformanceTool.name,
    arguments: { project_id: "prj_b00000000000000000000000", dimension: "country" },
  });
  expect(body.result.isError).toBe(true);
  expect(state.live).not.toHaveBeenCalled();
});
