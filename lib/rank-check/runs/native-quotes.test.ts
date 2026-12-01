import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ inline: vi.fn(() => true), requestCosts: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { marker: "preview" } }));
vi.mock("@/lib/providers/execution-extension", () => ({
  deploymentRankUsesNativeUnits: async () => false,
  hostedRankCheckEstimatedCostCents: async () => null,
  quoteDeploymentRankReservations: vi.fn(),
}));
vi.mock("@/lib/rank-check/inline-execution", () => ({
  inlineRankCheckExecutionEnabled: mocks.inline,
}));
vi.mock("@/lib/provider-rates/native-rank-request", () => ({
  loadNativeRankRequestCosts: mocks.requestCosts,
}));

import { verifyLaunchPreviewToken } from "./launch-preflight";
import { quoteRunRows } from "./native-quotes";
import { createPreviewToken } from "./preview-token";

type QuoteArgs = Parameters<typeof quoteRunRows>;
const rows = [
  { id: "keyword_1", text: "rank tracker" },
  { id: "keyword_2", text: "site:example.com rank tracker" },
] as QuoteArgs[0];
const connection = {
  credentialSource: "own",
  credentialsEncrypted: "encrypted",
  id: "connection_1",
  provider: "dataforseo",
  rateContext: { entries: [], manualAmountCents: null },
} as QuoteArgs[3];
const launchTransaction = { marker: "launch" } as unknown as QuoteArgs[4];
const now = new Date("2026-11-19T10:00:00.000Z");
const scope = {
  depth: null,
  projectId: "project_1",
  providerId: null,
  selectionHash: "a".repeat(64),
  sourceHash: "b".repeat(64),
  trigger: "manual" as const,
};

/** The dialog signs the preview quote; the launch re-quotes under its lock and must agree. */
function launchAccepts(previewCents: number | null, launchCents: number | null) {
  const signed = createPreviewToken({ ...scope, estimateCents: previewCents ?? -1 }, now);
  verifyLaunchPreviewToken(
    {
      previewToken: signed.token,
      project: { id: scope.projectId },
      trigger: scope.trigger,
    } as never,
    launchCents,
    scope.selectionHash,
    now,
    scope.sourceHash,
  );
}

describe("quoteRunRows", () => {
  beforeEach(() => {
    process.env.BISIBILITY_SECRETS_KEY = Buffer.alloc(32, 1).toString("base64");
    mocks.inline.mockReturnValue(true);
    // One read of each actual request, as the credential-bound quote prices it.
    mocks.requestCosts.mockResolvedValue([0.4, 2]);
  });
  afterEach(() => {
    delete process.env.BISIBILITY_SECRETS_KEY;
    vi.clearAllMocks();
  });

  it("gives the preview and the launch the same maximum, which covers both reads", async () => {
    const preview = await quoteRunRows(rows, 10, {}, connection);
    const launch = await quoteRunRows(rows, 10, {}, connection, launchTransaction);

    expect(mocks.requestCosts.mock.calls.map(([db]) => db)).toEqual([
      { marker: "preview" },
      { marker: "launch" },
    ]);
    expect(preview.maxReadsPerCheck).toBe(2);
    expect(preview.targets.map((target) => target.cost)).toEqual([0.8, 4]);
    expect(preview.costCents).toBe(4.8);
    expect(launch).toEqual(preview);
    expect(() => launchAccepts(preview.costCents, launch.costCents)).not.toThrow();
  });

  it("would refuse the launch if the two sides priced a different number of reads", async () => {
    const preview = await quoteRunRows(rows, 10, {}, connection);
    const oneRead = await quoteRunRows(
      rows,
      10,
      { restoreAlteredSerpResults: false },
      connection,
      launchTransaction,
    );

    expect(oneRead.maxReadsPerCheck).toBe(1);
    expect(oneRead.costCents).toBe(2.4);
    expect(() => launchAccepts(preview.costCents, oneRead.costCents)).toThrow("mismatch");
  });

  it("keeps the preview and the launch on one page when restoration is off", async () => {
    mocks.requestCosts.mockResolvedValue([0.2, 1]);
    const input = { restoreAlteredSerpResults: false };
    const preview = await quoteRunRows(rows, 10, input, connection);
    const launch = await quoteRunRows(rows, 10, input, connection, launchTransaction);

    expect(preview.maxReadsPerCheck).toBe(1);
    expect(preview.targets.map((target) => target.cost)).toEqual([0.2, 1]);
    expect(preview.costCents).toBe(1.2);
    expect(launch).toEqual(preview);
    expect(mocks.requestCosts).toHaveBeenCalledWith({ marker: "preview" }, expect.anything(), [
      { depth: 10, keyword: "rank tracker", restoreAlteredSerpResults: false },
      { depth: 10, keyword: "site:example.com rank tracker", restoreAlteredSerpResults: false },
    ]);
    expect(() => launchAccepts(preview.costCents, launch.costCents)).not.toThrow();
  });
});
