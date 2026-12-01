import type { BusinessTransaction } from "@/lib/business-location-store/context";
import { hostOrganicReportPolicy, RANK_REPORT_HOST_LIMITS } from "@/lib/rank-reports/host-policy";
import { expect, it, vi } from "vitest";
import { readLocalReportInTransaction } from "./read";
import {
  localCheck,
  localFixtureAsOf,
  localFixtureScope,
  localFixtureSelection,
} from "./test-fixtures";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

const project = {
  id: localFixtureScope.projectId,
  publicId: "prj_abcdefghijklmnopqrstuvwx",
};
const keyword = {
  id: "keyword-internal",
  publicId: localFixtureSelection.scope.id,
  text: "Synthetic keyword",
};

vi.mock("@/lib/business-location-store/access", () => ({
  businessReadProjectScope: async () => ({ project }),
}));
vi.mock("./subject", () => ({
  resolveDashboardLocalSubject: async () => ({
    row: { id: localFixtureScope.entityId },
    location: { currentRevision: { snapshot: { name: "Synthetic" } } },
  }),
}));
vi.mock("./cohort", () => ({
  localAssignmentCohort: async () => ({ included: [keyword], exclusions: [] }),
}));

it("finishes the Local check count before counting observation items on the same transaction", async () => {
  const queries: string[] = [];
  const checkCount = vi.fn(async () => {
    await Promise.resolve();
    queries.push("check count finished");
    return 1;
  });
  const itemCount = vi.fn(async () => {
    queries.push("item count started");
    return 1;
  });
  const tx = {
    rankCheck: {
      count: checkCount,
      findMany: vi.fn().mockResolvedValue([localCheck(keyword.id, 2)]),
    },
    observationItem: { count: itemCount },
    businessMatchDecision: {
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
    },
  } as unknown as BusinessTransaction;

  const report = await readLocalReportInTransaction(
    tx,
    project.publicId,
    { actor: { id: "fixture-user" } },
    localFixtureSelection,
    { device: "all", range: "7d", marketIds: [], tag: null },
    {
      asOf: localFixtureAsOf,
      limits: RANK_REPORT_HOST_LIMITS,
      policyAt: (asOf) => hostOrganicReportPolicy(asOf, 7),
      loadMetadata: async () => new Map(),
    },
  );

  const where = {
    keyword: { projectId: project.id },
    keywordId: { in: [keyword.id] },
    createdAt: { lte: localFixtureAsOf },
  };
  expect(queries).toEqual(["check count finished", "item count started"]);
  expect(checkCount).toHaveBeenCalledWith({ where });
  expect(itemCount).toHaveBeenCalledWith({
    where: { observationRun: { projectId: project.id, rankCheck: where } },
  });
  expect(report).toMatchObject({ expected: 1, retainedChecks: 1 });
});
