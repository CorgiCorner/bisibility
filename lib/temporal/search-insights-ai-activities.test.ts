import { beforeEach, expect, it, vi } from "vitest";

const { findMany, syncSurface } = vi.hoisted(() => ({ findMany: vi.fn(), syncSurface: vi.fn() }));

vi.mock("../db/prisma", () => ({ prisma: { project: { findMany } } }));
vi.mock("../search-insights/sync/ai-sync", () => ({
  runAiSearchSyncForProject: syncSurface,
  runAiSearchSyncForProjectSurfaces: vi.fn(),
}));

const { listSearchInsightsAiProjectIdsActivity, runSearchInsightsAiSyncActivity } = await import(
  "./search-insights-ai-activities"
);

const ids = Array.from({ length: 40 }, (_, index) => `project_${100 + index}`);
const rows = ids.map((id) => ({ id }));

beforeEach(() => findMany.mockReset());

it("returns the first page with a cursor and reads the next page exclusively", async () => {
  findMany.mockResolvedValueOnce(rows.slice(0, 21)).mockResolvedValueOnce(rows.slice(20));

  const first = await listSearchInsightsAiProjectIdsActivity(null);
  expect(first).toEqual({ nextCursor: ids[19], projectIds: ids.slice(0, 20) });
  expect(findMany.mock.calls[0]?.[0]).toMatchObject({
    orderBy: { id: "asc" },
    select: { id: true },
    take: 21,
    where: { providerConnections: { some: { provider: "gsc" } } },
  });
  expect(findMany.mock.calls[0]?.[0].where).not.toHaveProperty("id");

  await expect(listSearchInsightsAiProjectIdsActivity(first.nextCursor)).resolves.toEqual({
    nextCursor: null,
    projectIds: ids.slice(20),
  });
  expect(findMany.mock.calls[1]?.[0].where.id).toEqual({ gt: ids[19] });
});

it("ends on the first page at the exact page-size boundary", async () => {
  findMany.mockResolvedValueOnce(rows.slice(0, 20));
  await expect(listSearchInsightsAiProjectIdsActivity(null)).resolves.toEqual({
    nextCursor: null,
    projectIds: ids.slice(0, 20),
  });
});

it("passes the resumed range through the scheduled surface retry boundary", async () => {
  const input = {
    projectId: "prj_1",
    searchType: "discover",
    catchUp: {
      property: "sc-domain:example.com",
      end: "2026-06-05",
      start: "2026-05-18",
      remainingDays: 5,
    },
  } as const;
  const failed = new Error("storage offline");
  syncSurface.mockRejectedValueOnce(failed);
  await expect(runSearchInsightsAiSyncActivity(input)).rejects.toBe(failed);
  expect(syncSurface).toHaveBeenCalledExactlyOnceWith({
    ...input,
    analyticsTrigger: "scheduled",
    signal: undefined,
  });
});
