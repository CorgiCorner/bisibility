import {
  connection,
  envelope,
  fakeFetch,
  projectRow,
  rankCalls,
  resetWorld,
  serpPage,
  usLocation,
  world,
} from "@/lib/keyword-research/weak-spots.test-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleApiRequest } from "./router";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  location: vi.fn(),
  personalScope: vi.fn(),
  project: vi.fn(),
}));

vi.mock("./router", async (importOriginal) =>
  (await import("./response-capture.test-support")).captureRouter(await importOriginal()),
);
vi.mock("./auth", () => ({
  ApiAuthError: class ApiAuthError extends Error {},
  LEGACY_BEARER_PREFIXES: ["bsk_", "bsp_"],
  PERSONAL_TOKEN_PREFIX: "bsb_pat_live_",
  PROJECT_API_KEY_PREFIX: "bsb_key_",
  authenticateBearer: mocks.auth,
}));
vi.mock("./ratelimit", () => ({
  checkAnonymousRateLimit: async () => ({ headers: new Headers(), success: true }),
  checkRateLimit: async () => ({ headers: new Headers(), success: true }),
  rateLimitExceeded: vi.fn(),
}));
vi.mock("./idempotency", () => ({ withIdempotency: vi.fn((_input, execute) => execute()) }));
vi.mock("./personal-scope", () => ({ resolvePersonalProjectScope: mocks.personalScope }));
vi.mock("@/lib/db/prisma", async () => ({
  prisma: (await import("@/lib/keyword-research/weak-spots.test-fixture")).fakePrisma,
}));
vi.mock("@/lib/provider-lookups/connection-estimate", async () => ({
  requiredConnectionEstimate: (await import("@/lib/provider-lookups/paid-call-estimate"))
    .requiredEstimatedCostCents,
}));
vi.mock("@/lib/provider-usage/byok-evidence-storage", () => ({
  loadByokEvidence: async () => ({
    costCents: "0",
    costMeasurement: "recorded",
    measurementStatus: "recorded",
    quantityMeasurement: "recorded",
    usageQuantity: "1",
  }),
}));
vi.mock("@/lib/action-payment/availability", () => ({
  actionPaymentAvailability: async () => ({}),
}));
vi.mock("@/lib/keyword-research/context", async (original) => ({
  ...(await original<typeof import("@/lib/keyword-research/context")>()),
  keywordResearchProject: mocks.project,
  researchLocation: mocks.location,
}));
vi.mock("@/lib/keyword-research/paid-call", async () => ({
  paidProviderCall: (await import("@/lib/keyword-research/weak-spots.test-fixture"))
    .fakePaidProviderCall,
  ProviderLookupSignal: (await import("@/lib/provider-lookups/lookup-failure"))
    .ProviderLookupSignal,
}));

const publicId = "prj_a00000000000000000000000";
const keywords = ["red shoes", "blue shoes"];

function authenticate(scopes: string[]) {
  mocks.auth.mockResolvedValue({
    apiKey: { id: "key_1", projectId: "project", scopes },
    creatorRole: "owner",
    kind: "project_key",
    project: {
      domain: "example.com",
      id: "project",
      name: "Example",
      ownerId: "owner",
      publicId,
      writeMode: "writable",
    },
  });
}

async function post(body: object, projectId = publicId) {
  const path = ["projects", projectId, "keyword-weak-spots"];
  const response = await handleApiRequest(
    new Request(`https://example.com/api/v1/${path.join("/")}`, {
      body: JSON.stringify(body),
      headers: {
        authorization: "Bearer bsb_key_live_test_key",
        "Content-Type": "application/json",
      },
      method: "POST",
    }),
    path,
  );
  return { body: await response.json(), status: response.status };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.setSystemTime(new Date("2026-12-21T12:00:00Z"));
  resetWorld();
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.spyOn(console, "error").mockImplementation(() => {});
  authenticate(["write"]);
  mocks.project.mockImplementation(async (id: string) => projectRow(id));
  mocks.location.mockResolvedValue(usLocation);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("keyword weak spots API", () => {
  it("quotes for free, then runs once the quote is accepted", async () => {
    const estimate = await post({ estimate_only: true, keywords });
    expect(estimate).toMatchObject({
      body: {
        cached_count: 0,
        checked_count: 0,
        checked_count_estimate: 2,
        cost_cents: 0,
        estimate: true,
        estimated_cost_cents: 2.944,
        payment: { kind: "quote" },
        rows: [],
      },
      status: 200,
    });
    expect([world.http, world.attempts]).toEqual([[], []]);

    expect(await post({ keywords, require_payment: true })).toMatchObject({
      body: { details: { reason: "payment_quote_required" } },
      status: 409,
    });
    expect(world.http).toEqual([]);

    const result = await post({
      accepted_payment: { quote_token: estimate.body.payment.quote_token },
      keywords,
      require_payment: true,
    });
    expect(result).toMatchObject({
      body: { checked_count: 2, failed_count: 0, payment: { kind: "receipt" } },
      status: 200,
    });
    expect(result.body).not.toHaveProperty("estimate");
    expect(result.body.cost_cents).toBeLessThanOrEqual(estimate.body.estimated_cost_cents);
  });

  it("keeps an unknown rank apart from zero and never counts the project's own site", async () => {
    world.serp = () => serpPage(["example.com", "strong.org", "unknown.org", "zero.org"]);
    const ranks: Record<string, number> = { "example.com": 5, "strong.org": 100, "zero.org": 0 };
    world.ranks = (targets) =>
      envelope(
        [{ items: targets.map((target) => ({ rank: ranks[target] ?? null, target })) }],
        2.4,
      );
    const { body } = await post({ keywords: ["red shoes"] });
    expect(body.rows).toEqual([
      {
        keyword: "red shoes",
        serp_strength: {
          checked_at: "2026-12-21T12:00:00.000Z",
          results: [
            ["example.com", 5, true],
            ["strong.org", 100, false],
            ["unknown.org", null, false],
            ["zero.org", 0, false],
          ].map(([domain, domain_rank, own], index) => ({
            domain,
            domain_rank,
            own,
            position: index + 1,
            title: `Result ${index + 1}`,
            url: `https://${domain}/page`,
          })),
        },
        weak_spots: { count: 1, first_position: 4, threshold: 100, unknown_count: 1 },
      },
    ]);
  });

  it("returns only stored results when max_cost_cents is 0", async () => {
    expect(await post({ keywords, max_cost_cents: 0 })).toMatchObject({
      body: { details: { estimated_cost_cents: 2.944 } },
      status: 422,
    });
    expect(world.http).toEqual([]);
    await post({ keywords });
    world.http = [];
    expect(await post({ keywords, max_cost_cents: 0 })).toMatchObject({
      body: { cached_count: 2, checked_count: 0, cost_cents: 0 },
      status: 200,
    });
    expect(world.http).toEqual([]);
  });

  it("returns null, not zero weak spots, for a keyword that failed", async () => {
    world.serp = (keyword) =>
      keyword === "red shoes" ? envelope([], 0, 40501) : serpPage(["example.org"]);
    const { body } = await post({ keywords });
    expect(body).toMatchObject({ checked_count: 1, failed_count: 1 });
    expect(body.rows[0]).toEqual({
      keyword: "red shoes",
      serp_strength: null,
      weak_spots: null,
    });
  });

  it("reports positions without ranks when the ranks cannot be read", async () => {
    world.ranks = () => envelope([], 0, 40501);
    const { body } = await post({ keywords: ["red shoes"] });
    expect(body).toMatchObject({
      ranks_unavailable: true,
      rows: [{ weak_spots: { count: 0, first_position: null, unknown_count: 1 } }],
    });
    expect(rankCalls()).toHaveLength(1);
  });

  it("maps a provider failure and a restricted account to problems the caller can act on", async () => {
    world.serp = () => envelope([], 0, 40501);
    expect((await post({ keywords })).status).toBe(502);
    world.serp = () => envelope([], 0, 40201);
    expect(await post({ keywords })).toMatchObject({
      body: { detail: expect.stringContaining("restricted") },
      status: 422,
    });
  });

  it("needs a credential and write scope, for estimates too", async () => {
    authenticate(["read"]);
    for (const estimate_only of [false, true])
      expect((await post({ estimate_only, keywords })).status).toBe(403);
    const { ApiAuthError } = await import("./auth");
    mocks.auth.mockRejectedValue(new ApiAuthError("Missing bearer token."));
    expect((await post({ keywords })).status).toBe(401);
    expect(mocks.project).not.toHaveBeenCalled();
  });

  it("rejects another project and a connection the project does not have", async () => {
    expect((await post({ keywords }, "prj_b00000000000000000000000")).status).toBe(403);
    expect(mocks.project).not.toHaveBeenCalled();
    const foreign = { connection_id: "conn_b00000000000000000000000", keywords };
    expect((await post(foreign)).status).toBe(404);
    expect((await post({ connection_id: "connection_db_1", keywords })).status).toBe(400);
    expect(world.http).toEqual([]);
    expect((await post({ connection_id: connection.publicId, keywords })).status).toBe(200);
  });

  it.each([
    ["no keywords", { keywords: [] }],
    ["over 100 keywords", { keywords: Array.from({ length: 101 }, (_, n) => `phrase ${n}`) }],
    ["a long keyword", { keywords: ["a".repeat(81)] }],
    ["an unknown country", { keywords, location_key: "XX" }],
    ["an unknown language", { keywords, location_key: "US@xx" }],
    ["a negative limit", { keywords, max_cost_cents: -1 }],
  ])("rejects %s before any work", async (_name, body) => {
    expect((await post(body)).status).toBe(400);
    expect(mocks.project).not.toHaveBeenCalled();
  });

  it("passes the requested location to the check", async () => {
    await post({ estimate_only: true, keywords, location_key: "ES@en" });
    expect(mocks.location).toHaveBeenCalledWith(expect.anything(), "ES@en");
  });
});
