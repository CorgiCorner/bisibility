import { expect, it, vi } from "vitest";
import canonicalContract from "./canonical-contract.json";
import { getMcpToolDefinitions } from "./definitions";
import { keywordWeakSpotsTool } from "./keyword-weak-spots-contract";
import { dispatchMcpTool, mcpToolRestCall } from "./tools";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/router", () => ({
  handleApiRequest: mocks.request,
  handleMcpPreauthenticatedApiRequest: mocks.request,
}));

const project_id = "prj_a00000000000000000000000";
const input = {
  connection_id: "conn_a00000000000000000000000",
  estimate_only: true,
  fresh: false,
  keywords: ["rank tracker"],
  location_key: "US",
  max_cost_cents: 7,
};

it("is served once, from the standalone contract, with the same rules", () => {
  const served = getMcpToolDefinitions().filter(({ name }) => name === keywordWeakSpotsTool.name);
  expect(served).toEqual(
    canonicalContract.filter(({ name }) => name === keywordWeakSpotsTool.name),
  );
  expect(served).toHaveLength(1);
  const { annotations, description, inputSchema } = served[0];
  expect({ annotations, description }).toEqual({
    annotations: keywordWeakSpotsTool.annotations,
    description: keywordWeakSpotsTool.description,
  });
  // A misspelled estimate_only or max_cost_cents must fail instead of buying a check.
  expect(inputSchema.additionalProperties).toBe(false);
  expect(Object.keys(inputSchema.properties as object).sort()).toEqual(
    Object.keys(keywordWeakSpotsTool.inputSchema.properties).sort(),
  );
});

it("tells an agent the cost, the provider and what the numbers mean", () => {
  for (const fact of [
    "write scope",
    "Paid",
    "no other provider",
    "estimate_only first",
    "max_cost_cents",
    "under 100",
    "0 means no known links and counts as weak",
    "Null means the rank is unknown and is never weak",
  ])
    expect(keywordWeakSpotsTool.description).toContain(fact);
});

it("sends every advertised input to the REST operation", async () => {
  expect(Object.keys(keywordWeakSpotsTool.inputSchema.properties).sort()).toEqual(
    [...Object.keys(input), "project_id"].sort(),
  );
  expect(mcpToolRestCall(keywordWeakSpotsTool.name, { ...input, project_id })).toMatchObject({
    body: input,
    method: "POST",
    path: `/projects/${project_id}/keyword-weak-spots`,
    projectId: project_id,
  });

  mocks.request.mockImplementation(async (req: Request, path: string[]) =>
    Response.json({ body: await req.json(), path }),
  );
  const result = await dispatchMcpTool(
    keywordWeakSpotsTool.name,
    { ...input, project_id },
    "bsb_key_live_test",
  );
  expect(result.payload).toEqual({
    body: input,
    path: ["projects", project_id, "keyword-weak-spots"],
  });
});

it.each(["estimateOnly", "maxCostCents", "idempotency_key", "constructor"])(
  "rejects the unknown input %s before it can buy a check",
  async (field) => {
    mocks.request.mockClear();
    const misspelled = { keywords: ["rank tracker"], project_id, [field]: true };
    await expect(
      dispatchMcpTool(keywordWeakSpotsTool.name, misspelled, "bsb_key_live_test"),
    ).rejects.toThrow(`Unknown input: ${field}. Nothing was checked or charged.`);
    expect(mocks.request).not.toHaveBeenCalled();
    expect(keywordWeakSpotsTool.inputSchema.additionalProperties).toBe(false);
  },
);
