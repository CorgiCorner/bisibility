import { dateFromFrozenNow } from "@/tests/clock";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportObservabilityFacts } from "./import-observability";

const mocks = vi.hoisted(() => ({
  decrypt: vi.fn(),
  prisma: {
    $queryRaw: vi.fn(),
    providerConnection: { findUnique: vi.fn() },
    searchAnalyticsImport: { findFirst: vi.fn(), findUnique: vi.fn() },
    searchInsightsPropertyRegistry: { findFirst: vi.fn() },
    searchAnalyticsRequestUsage: { findFirst: vi.fn(), findMany: vi.fn() },
    searchAnalyticsSyncPartition: { findFirst: vi.fn(), findMany: vi.fn() },
  },
  projectDefaults: vi.fn(),
  readImportObservability: vi.fn(),
  requireReadableProject: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/providers/crypto", () => ({ decryptProviderCredentials: mocks.decrypt }));
vi.mock("@/lib/queries/_auth", () => ({ requireReadableProject: mocks.requireReadableProject }));
vi.mock("./import-observability-db", () => ({
  readImportObservability: mocks.readImportObservability,
}));
vi.mock("@/lib/queries/workspace-request-data", () => ({
  getRequestProjectDefaults: mocks.projectDefaults,
}));

const { getSearchInsightsContext, loadSearchInsightsScope } = await import("./context");

const importRow = {
  availabilityBoundarySource: "metadata",
  capHitDays: 2,
  cursorDate: new Date("2025-10-08T00:00:00.000Z"),
  daysDone: 270,
  daysTotal: 480,
  earliestTargetDate: new Date("2025-03-08T00:00:00.000Z"),
  finalizedThroughDate: new Date("2026-07-08T00:00:00.000Z"),
  lastProbeAt: dateFromFrozenNow({ hours: -15, minutes: -40 }),
  lastSyncStartedAt: dateFromFrozenNow({ hours: -17 }),
  newestFinalizedDate: new Date("2026-07-08T00:00:00.000Z"),
  pausedReason: null,
  plannedRetentionMonths: 6,
  state: "running",
};

const importFacts: ImportObservabilityFacts = {
  consecutiveDays: 56,
  deepHistoryMonths: { completed: 1, target: 6 },
  lastActivityAt: null,
  lastProbeAt: null,
  qualifyingDays: 28,
  readyThrough: {
    d1: { current: true, previous: true },
    d7: { current: true, previous: true },
    d28: { current: true, previous: true },
    d90: { current: false, previous: false },
  },
  stall: { expectedBatchMs: 0, expectedDayMs: 0, nextRequestInMs: 0, silenceMs: 0, thresholdMs: 0 },
  targetDays: 28,
};

const firstLookWindow = {
  current: { end: "2026-07-08", start: "2026-07-08" },
  previous: { end: "2026-07-07", start: "2026-07-07" },
};

function daySpan({ end, start }: { end: string; start: string }) {
  return (
    (Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / 86_400_000 + 1
  );
}

function factsWith(readyThrough: ImportObservabilityFacts["readyThrough"]) {
  return { ...importFacts, readyThrough };
}
function readiness(
  d1 = false,
  d7 = false,
  d28 = false,
  d90 = false,
): ImportObservabilityFacts["readyThrough"] {
  return {
    d1: { current: d1, previous: false },
    d7: { current: d7, previous: false },
    d28: { current: d28, previous: false },
    d90: { current: d90, previous: false },
  };
}

describe("getSearchInsightsContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireReadableProject.mockResolvedValue({ project: { id: "internal_1" } });
    mocks.projectDefaults.mockResolvedValue({ searchSyncPace: "normal" });
    mocks.readImportObservability.mockResolvedValue(importFacts);
    mocks.decrypt.mockReturnValue({ apiKey: "token", login: "sc-domain:example.com" });
    mocks.prisma.providerConnection.findUnique.mockResolvedValue({
      credentialsEncrypted: "v2:key:iv:tag:value",
      status: "connected",
    });
    mocks.prisma.searchAnalyticsImport.findFirst.mockResolvedValue(null);
    mocks.prisma.searchAnalyticsImport.findUnique.mockResolvedValue(importRow);
    mocks.prisma.searchInsightsPropertyRegistry.findFirst.mockResolvedValue(null);
    mocks.prisma.searchAnalyticsSyncPartition.findFirst.mockResolvedValue(null);
    mocks.prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue([]);
    mocks.prisma.searchAnalyticsRequestUsage.findFirst.mockResolvedValue(null);
    mocks.prisma.searchAnalyticsRequestUsage.findMany.mockResolvedValue([]);
    mocks.prisma.$queryRaw.mockResolvedValue([{ queries: 1284n }]);
  });

  it("reports the connected property, the finalized window and the stored row counts", async () => {
    const scope = await loadSearchInsightsScope("prj_1");
    const context = await getSearchInsightsContext("prj_1", { scope });
    expect(mocks.requireReadableProject).toHaveBeenCalledWith("prj_1");
    expect(mocks.prisma.providerConnection.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId_provider: { projectId: "internal_1", provider: "gsc" } },
      }),
    );
    expect(context.connection).toEqual({
      property: {
        displayName: "example.com",
        kind: "domain",
        kindLabel: "domain",
        value: "sc-domain:example.com",
      },
      status: "connected",
    });
    expect(context.period.id).toBe("7");
    expect(context.period.comparison).toBe("previous_period");
    expect(context.window).toEqual({
      current: { end: "2026-07-08", start: "2026-07-02" },
      previous: { end: "2026-07-01", start: "2026-06-25" },
    });
    expect(context.counts).toEqual({ queries: 1284 });
    expect(context.importState).toMatchObject({
      facts: scope.importFacts,
      plannedRetentionMonths: 6,
      state: "running",
    });
    expect(context.importState?.facts).toBe(scope.importFacts);
    expect(mocks.readImportObservability).toHaveBeenCalledOnce();
    expect(context.yoy).toEqual({ monthsImported: 9, required: 13 });
  });

  it("counts grouped queries without reading the page table", async () => {
    const scope = await loadSearchInsightsScope("prj_1");
    await getSearchInsightsContext("prj_1", { scope });

    const statement = mocks.prisma.$queryRaw.mock.calls[0]?.[0];
    expect(statement.sql).not.toContain('"search_analytics_page_daily"');
    expect(statement.sql).toContain('GROUP BY "query"');
  });

  it.each([
    ["first day", factsWith(readiness(true)), "1", firstLookWindow],
    ["7 days", factsWith(readiness(true, true)), "7", expect.any(Object)],
    ["28 days", factsWith(readiness(true, true, true)), "7", expect.any(Object)],
    ["90 days", factsWith(readiness(true, true, true, true)), "7", expect.any(Object)],
    ["no days", factsWith(readiness()), "7", null],
  ])("%s selects the ready window", async (_label, facts, period, window) => {
    mocks.readImportObservability.mockResolvedValue(facts);
    const scope = await loadSearchInsightsScope("prj_1", { period: "unavailable" });
    expect(scope.period).toMatchObject(period === "1" ? { days: 1, id: period } : { id: period });
    expect(scope.window).toEqual(window);
  });

  it.each([
    ["first look", factsWith(readiness(true))],
    ["7-day preset", factsWith(readiness(true, true))],
    ["28-day preset", factsWith(readiness(true, true, true))],
    ["90-day preset", factsWith(readiness(true, true, true, true))],
  ])("keeps the %s period and window span aligned", async (_label, facts) => {
    mocks.readImportObservability.mockResolvedValue(facts);

    const scope = await loadSearchInsightsScope("prj_1", { period: "unavailable" });

    expect(scope.window).not.toBeNull();
    expect(daySpan(scope.window?.current as { end: string; start: string })).toBe(
      scope.period.days,
    );
  });

  it.each(["28", "90"])("preserves an explicitly selected %s-day window when ready", async (id) => {
    mocks.readImportObservability.mockResolvedValue(factsWith(readiness(true, true, true, true)));
    const scope = await loadSearchInsightsScope("prj_1", { period: id });
    expect(scope.period.id).toBe(id);
    expect(daySpan(scope.window?.current as { end: string; start: string })).toBe(Number(id));
  });

  it("uses the active property's configured retention and gentle request rate", async () => {
    mocks.projectDefaults.mockResolvedValue({
      searchSyncImportMonths: 12,
      searchSyncPace: "gentle",
    });
    await loadSearchInsightsScope("prj_1");
    expect(mocks.readImportObservability).toHaveBeenCalledWith(
      expect.objectContaining({ plannedRetentionMonths: 12, requestSetsPerHour: 21 }),
    );
  });

  it("moves the window with a requested period and falls back to a ready preset", async () => {
    const seven = await getSearchInsightsContext("prj_1", { period: "7" });
    expect(seven.window?.current).toEqual({ end: "2026-07-08", start: "2026-07-02" });
    const invalid = await getSearchInsightsContext("prj_1", { period: "31" });
    expect(invalid.period.days).toBe(7);
    mocks.readImportObservability.mockResolvedValue(factsWith(readiness(true, true)));
    const unavailable28 = await loadSearchInsightsScope("prj_1", { period: "28" });
    const requestedFirstLook = await loadSearchInsightsScope("prj_1", { period: "1" });
    expect([unavailable28.period.id, requestedFirstLook.period.id]).toEqual(["7", "7"]);
  });

  it("applies year over year only after thirteen months are imported", async () => {
    mocks.prisma.searchAnalyticsImport.findUnique.mockResolvedValue({
      ...importRow,
      cursorDate: new Date("2025-03-08T00:00:00.000Z"),
    });
    const ready = await loadSearchInsightsScope("prj_1", {
      comparison: "yoy",
      period: "7",
    });
    expect(ready.period.comparison).toBe("year_over_year");
    expect(ready.window).toEqual({
      current: { end: "2026-07-08", start: "2026-07-02" },
      previous: { end: "2025-07-08", start: "2025-07-02" },
    });

    mocks.prisma.searchAnalyticsImport.findUnique.mockResolvedValue(importRow);
    const unavailable = await loadSearchInsightsScope("prj_1", {
      comparison: "yoy",
      period: "7",
    });
    expect(unavailable.period.comparison).toBe("previous_period");
  });

  it("reads no rows and no import when nothing is connected", async () => {
    mocks.prisma.providerConnection.findUnique.mockResolvedValue(null);
    const context = await getSearchInsightsContext("prj_1");
    expect(context.connection).toEqual({ property: null, status: "not_connected" });
    expect(context.importState).toBeNull();
    expect(context.window).toBeNull();
    expect(context.counts).toEqual({ queries: 0 });
    expect(mocks.prisma.searchAnalyticsImport.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("keeps the stored property visible while the connection needs a new consent", async () => {
    mocks.prisma.providerConnection.findUnique.mockResolvedValue({
      credentialsEncrypted: "v2:key:iv:tag:value",
      status: "needs_reauth",
    });
    const context = await getSearchInsightsContext("prj_1");
    expect(context.connection.status).toBe("needs_reauth");
    expect(context.connection.property?.value).toBe("sc-domain:example.com");
  });

  it("treats undecryptable credentials as no property rather than failing the page", async () => {
    mocks.decrypt.mockImplementation(() => {
      throw new Error("bad key");
    });
    const context = await getSearchInsightsContext("prj_1");
    expect(context.connection).toEqual({ property: null, status: "not_connected" });
    expect(context.window).toBeNull();
  });

  it("selects an archived property only when the project registry marks it archived", async () => {
    mocks.prisma.searchInsightsPropertyRegistry.findFirst.mockResolvedValue({
      ga4PropertyId: null,
      propertyKey: "sc-domain:archived.example.com",
    });
    const scope = await loadSearchInsightsScope("prj_1", {
      property: "SC-DOMAIN:Archived.example.com/",
    });
    expect(mocks.prisma.searchInsightsPropertyRegistry.findFirst).toHaveBeenCalledWith({
      select: { ga4PropertyId: true, propertyKey: true },
      where: {
        projectId: "internal_1",
        propertyKey: "sc-domain:archived.example.com",
        status: "archived",
      },
    });
    expect(scope.connection.property?.value).toBe("sc-domain:example.com");
    expect(scope.property).toBe("sc-domain:archived.example.com");
    expect(scope.view).toBe("archived");
  });

  it("rejects an unbacked archived request without changing the active selection", async () => {
    const scope = await loadSearchInsightsScope("prj_1", {
      property: "sc-domain:unknown.example.com",
    });
    expect(scope.property).toBe("sc-domain:example.com");
    expect(scope.view).toBe("active");
  });

  it("does not expose GA4 sessions while viewing archived Search Console data", async () => {
    mocks.prisma.searchAnalyticsImport.findFirst.mockResolvedValue({ id: "import_archived" });
    const scope = await loadSearchInsightsScope("prj_1", {
      property: "sc-domain:archived.example.com",
    });
    expect(scope.organicSessions).toEqual({
      importState: null,
      keyEventsConfigured: null,
      property: null,
      status: "not_connected",
    });
  });

  it("returns no sessions for an archived view with no recorded Analytics pairing", async () => {
    mocks.prisma.searchAnalyticsImport.findFirst.mockResolvedValue({ id: "import_archived" });
    mocks.prisma.searchInsightsPropertyRegistry.findFirst.mockResolvedValue(null);
    const scope = await loadSearchInsightsScope("prj_1", {
      property: "sc-domain:archived.example.com",
    });
    expect(mocks.prisma.searchInsightsPropertyRegistry.findFirst).toHaveBeenCalledWith({
      select: { ga4PropertyId: true, propertyKey: true },
      where: {
        projectId: "internal_1",
        propertyKey: "sc-domain:archived.example.com",
        status: "archived",
      },
    });
    expect(scope.organicSessions).toEqual({
      importState: null,
      keyEventsConfigured: null,
      property: null,
      status: "not_connected",
    });
  });

  it("exposes archived sessions only through the recorded Analytics pairing when it covers the archived window", async () => {
    mocks.prisma.searchAnalyticsImport.findFirst.mockResolvedValue({ id: "import_archived" });
    mocks.prisma.searchAnalyticsImport.findUnique.mockImplementation(({ where }) =>
      where.projectId_property_source.property === "sc-domain:archived.example.com"
        ? {
            ...importRow,
            finalizedThroughDate: new Date("2026-07-08T00:00:00.000Z"),
            state: "completed",
          }
        : importRow,
    );
    mocks.prisma.searchInsightsPropertyRegistry.findFirst.mockResolvedValue({
      ga4PropertyId: "123456789",
      propertyKey: "sc-domain:archived.example.com",
    });
    const scope = await loadSearchInsightsScope("prj_1", {
      property: "sc-domain:archived.example.com",
    });
    expect(mocks.prisma.searchInsightsPropertyRegistry.findFirst).toHaveBeenCalledWith({
      select: { ga4PropertyId: true, propertyKey: true },
      where: {
        projectId: "internal_1",
        propertyKey: "sc-domain:archived.example.com",
        status: "archived",
      },
    });
    expect(scope.organicSessions).toMatchObject({
      property: "123456789",
      status: "connected",
    });
  });

  it("uses the creator property for Performance without resolving a website sessions connection", async () => {
    const profile = "sc-creator-profile:example.com/channel/CreatorId";
    mocks.prisma.providerConnection.findUnique.mockResolvedValueOnce({
      credentialsEncrypted: "fixture",
      status: "connected",
    });
    mocks.decrypt.mockReturnValueOnce({ login: profile });
    const result = await loadSearchInsightsScope("prj_test");
    expect(result.property).toBe(profile);
    expect(result.connection.property).toMatchObject({ kind: "platform", value: profile });
    expect(result.organicSessions.property).toBeNull();
    expect(mocks.prisma.providerConnection.findUnique).toHaveBeenCalledTimes(1);
  });
});
