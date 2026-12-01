import { defaultRankTrackerQueryState } from "@/lib/keywords/rank-tracker-query";
import { hostOrganicReportPolicy } from "@/lib/rank-reports/host-policy";
import { reportAsOf, reportKeyword, reportProject } from "@/lib/rank-reports/report-test-fixture";
import { describe, expect, it, vi } from "vitest";
import type { RankTrackerReportOptions } from "./rank-tracker-report-model";
import { selectRankTrackerReportKeywords } from "./rank-tracker-report-selection";

const transaction = vi.fn();
function options(): RankTrackerReportOptions {
  return {
    asOf: reportAsOf,
    db: { $transaction: transaction },
    policyAt: (at) => hostOrganicReportPolicy(at, 7),
    loadMetadata: async () => new Map(),
    limits: { maxTargets: 1000, maxChecks: 1000, maxItems: 1000 },
  };
}
const context = { actor: { id: "verified-session" }, transport: "session" as const };
describe("General exact report-time fence", () => {
  it.each([
    {
      view: "general" as const,
      subject: null,
      comparisonDays: 28 as const,
      asOf: reportAsOf.toISOString(),
    },
    {
      view: "general" as const,
      subject: null,
      comparisonDays: 7 as const,
      asOf: "2026-10-11T12:00:00.000Z",
    },
    { view: "local" as const, subject: null, comparisonDays: 7 as const, asOf: null },
  ])(
    "refuses conflicting time/period/surface before any database read: %j",
    async (reportScope) => {
      transaction.mockClear();
      await expect(
        selectRankTrackerReportKeywords(
          context,
          {
            projectRef: reportProject.publicId,
            query: { ...defaultRankTrackerQueryState, reportScope },
          },
          options(),
        ),
      ).rejects.toThrow();
      expect(transaction).not.toHaveBeenCalled();
    },
  );
});

it("authorizes the report once and reads candidates once in the project snapshot", async () => {
  const candidate = {
    createdAt: new Date("2026-10-01T00:00:00Z"),
    device: "desktop",
    id: "keyword-db",
    intent: null,
    location: "United States",
    locationRef: {
      canonicalKey: "US",
      cityName: null,
      countryCode: "US",
      displayName: "United States",
      gl: "us",
      hl: "en",
      id: "location-db",
      kind: "country",
    },
    publicId: reportKeyword,
    schedule: null,
    tags: [],
    targetUrl: null,
    text: "Example",
    topic: null,
  };
  const tx = {
    $queryRaw: vi
      .fn()
      .mockImplementation(([query]) =>
        query.includes("FROM projects")
          ? [{ ...reportProject, domain: "example.test", active: true, role: "viewer" }]
          : [{ id: context.actor.id, role: "viewer" }],
      ),
    project: {
      findFirst: vi.fn().mockResolvedValue(reportProject),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ ...reportProject, domain: "example.test" }),
    },
    keyword: {
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([candidate]),
    },
    projectDefaults: { findUnique: vi.fn().mockResolvedValue(null) },
    projectMarket: { findMany: vi.fn().mockResolvedValue([]) },
    rankCheck: { count: vi.fn().mockResolvedValue(0) },
  };
  transaction.mockImplementationOnce((read) => read(tx));

  const selection = await selectRankTrackerReportKeywords(
    context,
    { projectRef: reportProject.publicId, query: defaultRankTrackerQueryState },
    options(),
  );

  expect(selection.selectedKeywordIds).toEqual([reportKeyword]);
  expect(tx.project.findFirst).not.toHaveBeenCalled();
  expect(tx.project.findUniqueOrThrow).not.toHaveBeenCalled();
  expect(tx.$queryRaw).toHaveBeenCalledOnce();
  expect(tx.keyword.findMany).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      where: expect.objectContaining({
        archivedAt: null,
        createdAt: { lte: reportAsOf },
        projectId: reportProject.id,
      }),
    }),
  );
});
