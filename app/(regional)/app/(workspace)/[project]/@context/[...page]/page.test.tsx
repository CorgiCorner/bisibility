import { KeywordHeaderContext } from "@/components/keywords/KeywordHeaderContext";
import { KeywordHeaderContextBoundary } from "@/components/keywords/KeywordHeaderContextBoundary";
import { keywordRows } from "@/components/keywords/keywords-fixtures";
import { RankTrackerHeaderContext } from "@/components/keywords/RankTrackerHeaderContext";
import { OverviewHeaderContextBoundary } from "@/components/overview/OverviewHeaderContextBoundary";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectHeaderContext from "./page";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  readable: vi.fn(),
  targetContext: vi.fn(),
  headerMarkets: vi.fn(),
  overviewMarkets: vi.fn(),
  personalContext: vi.fn(),
}));
vi.mock("@/lib/capacity/client-actions", () => ({ addKeywordsMatrix: vi.fn() }));
vi.mock("@/lib/queries/_auth", () => ({
  resolveProjectAccess: mocks.access,
  requireReadableProject: mocks.readable,
}));
vi.mock("@/lib/queries/keyword-target-context", () => ({
  getKeywordTargetContext: mocks.targetContext,
}));
vi.mock("@/lib/queries/rank-tracker-personal-context", () => ({
  loadRankTrackerPersonalContext: mocks.personalContext,
}));
vi.mock("@/lib/queries/header-markets", () => ({ listHeaderMarkets: mocks.headerMarkets }));
vi.mock("@/lib/actions/keyword", () => ({ addKeywordsMatrix: vi.fn() }));
vi.mock("@/lib/actions/keyword-bulk", () => ({ bulkDeleteKeywords: vi.fn() }));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { projectMarket: { findMany: mocks.overviewMarkets } },
}));

const keyword = { ...keywordRows[0], id: "kw_a00000000000000000000000" };
const projectId = "prj_a00000000000000000000000";
const readable = (role: string, writeMode = "active") => ({
  actor: { memberships: [{ projectId: "project_db", role }] },
  project: { id: "project_db", publicId: projectId, writeMode },
});
const route = (page: string[]) =>
  ProjectHeaderContext({ params: Promise.resolve({ page, project: projectId }) });

// The slot renders inside the shell's client boundary, which carries the shell catalogs alone,
// so every keyword surface here has to be wrapped in its own message boundary.
async function slotContent(page: string[]) {
  const element = await route(page);
  if (!element) return element;
  expect(element.type).toBe(KeywordHeaderContextBoundary);
  return (element.props as { children: { props: unknown; type: unknown } }).children;
}

describe("project header context route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.personalContext.mockResolvedValue({
      state: { lens: { device: "all", locationId: null }, filters: {}, search: "" },
    });
    mocks.access.mockResolvedValue({ publicId: projectId });
    mocks.readable.mockResolvedValue(readable("owner"));
    mocks.headerMarkets.mockResolvedValue([]);
    mocks.targetContext.mockResolvedValue({ projectMarkets: { markets: [] }, targets: [keyword] });
  });

  it("loads dashboard markets and the Markets sheet destination for a writable member", async () => {
    mocks.readable.mockResolvedValue(readable("member"));
    mocks.overviewMarkets.mockResolvedValue([
      { locationId: "loc_es_es", location: { displayName: "Spain", languageLabel: "Spanish" } },
    ]);
    const element = await route(["dashboard"]);
    expect(element?.type).toBe(OverviewHeaderContextBoundary);
    expect(element?.props).toEqual({
      options: [{ label: "Spain", secondary: "Spanish", value: "loc_es_es" }],
      addMarketHref: `/app/${projectId}/markets?new-market=1`,
    });
    expect(mocks.overviewMarkets).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: "project_db", status: "active" } }),
    );
  });

  it.each([
    ["viewer", "active"],
    ["owner", "migration_hold"],
    ["owner", "migrated"],
  ])("keeps dashboard market options read-only for %s with write mode %s", async (role, mode) => {
    mocks.readable.mockResolvedValue(readable(role, mode));
    mocks.overviewMarkets.mockResolvedValue([
      { locationId: "loc_es_es", location: { displayName: "Spain", languageLabel: "Spanish" } },
    ]);
    expect((await route(["dashboard"]))?.props).toEqual({
      options: [{ label: "Spain", secondary: "Spanish", value: "loc_es_es" }],
    });
  });

  it("loads keyword context in the header slot on direct detail navigation", async () => {
    const element = await slotContent(["rank-tracker", keyword.id]);
    expect(element?.type).toBe(KeywordHeaderContext);
    expect(element?.props).toMatchObject({
      keyword,
      projectId,
      targets: [keyword],
      canCreateKeyword: true,
      canUpdateKeyword: true,
    });
    expect(mocks.targetContext).toHaveBeenCalledWith(projectId, keyword.id);
    expect(mocks.headerMarkets).not.toHaveBeenCalled();
  });

  it("keeps selectors but disables management for a viewer", async () => {
    mocks.readable.mockResolvedValue(readable("viewer"));
    expect((await slotContent(["rank-tracker", keyword.id]))?.props).toMatchObject({
      canCreateKeyword: false,
      canUpdateKeyword: false,
    });
  });

  it("does not show another keyword's context when the target is missing", async () => {
    mocks.targetContext.mockResolvedValue({ projectMarkets: { markets: [] }, targets: [] });
    expect(await route(["rank-tracker", keyword.id])).toBeNull();
  });

  it("keeps the standard market context on the rank tracker list", async () => {
    const result = await slotContent(["rank-tracker"]);
    expect(result?.type).toBe(RankTrackerHeaderContext);
    expect(result?.props).toMatchObject({ contexts: [], projectRef: projectId });
    expect(mocks.headerMarkets).toHaveBeenCalledWith(projectId);
    expect(mocks.targetContext).not.toHaveBeenCalled();
  });

  it.each(["markets", "settings", "integrations", "runs"])(
    "clears the parallel slot on %s without querying markets",
    async (section) => {
      expect(await route([section])).toBeNull();
      expect(mocks.headerMarkets).not.toHaveBeenCalled();
      expect(mocks.targetContext).not.toHaveBeenCalled();
    },
  );
  it("does not load keyword targets on unrelated pages", async () => {
    expect(await route(["runs", "schedules"])).toBeNull();
    expect(mocks.targetContext).not.toHaveBeenCalled();
  });
});

it("uses the canonical personal/default resolution for header scope", async () => {
  const state = {
    lens: { device: "mobile", locationId: "krakow" },
    filters: {},
    search: "service",
  };
  mocks.personalContext.mockResolvedValue({ state });
  const result = await slotContent(["rank-tracker"]);
  expect(mocks.personalContext).toHaveBeenCalledWith(projectId, {});
  expect(result?.props).toMatchObject({ savedView: state });
});
