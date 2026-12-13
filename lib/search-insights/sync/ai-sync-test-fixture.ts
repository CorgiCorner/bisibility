import { beforeEach, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  activationRefusalOf: vi.fn(),
  assertRequestAccess: vi.fn(),
  createSession: vi.fn(),
  evaluateAlerts: vi.fn(),
  executeRaw: vi.fn(),
  fetchEnvelope: vi.fn(),
  gscImportFindUnique: vi.fn(),
  isProjectSyncPaused: vi.fn(),
  markProviderNeedsReauth: vi.fn(),
  noteAnalyticsRowsStored: vi.fn(),
  probeFreshness: vi.fn(),
  requestUsageCreate: vi.fn(),
  requestUsageUpdate: vi.fn(),
  requestUsageUpdateMany: vi.fn(),
  resolveConnection: vi.fn(),
  registryFindFirst: vi.fn().mockResolvedValue(null),
  searchAnalyticsAiDailyCreateMany: vi.fn(),
  searchAnalyticsAiDailyDeleteMany: vi.fn(),
  searchAnalyticsAiPageDailyCreateMany: vi.fn(),
  searchAnalyticsAiPageDailyDeleteMany: vi.fn(),
  setAnalyticsSyncConnection: vi.fn(),
  syncPartitionCreateMany: vi.fn(),
  syncPartitionDeleteMany: vi.fn(),
  syncPartitionFindMany: vi.fn(),
  syncPartitionUpsert: vi.fn(),
}));

vi.mock("@/lib/alerts/ai-search-evaluate", async (importOriginal) => {
  const { evaluateAiSearchMetricChangeAfterSync } =
    await importOriginal<typeof import("@/lib/alerts/ai-search-evaluate")>();
  return {
    evaluateAiSearchMetricChangeAfterSync: mocks.evaluateAlerts.mockImplementation(
      evaluateAiSearchMetricChangeAfterSync,
    ),
  };
});

vi.mock("@/lib/analytics/analytics-sync-scope", () => ({
  noteAnalyticsRowsStored: mocks.noteAnalyticsRowsStored,
  setAnalyticsSyncConnection: mocks.setAnalyticsSyncConnection,
  withAnalyticsSyncScope: async (_ctx: unknown, fn: () => Promise<unknown>) => fn(),
}));

vi.mock("@/lib/operations/access-error", () => ({
  activationRefusalOf: mocks.activationRefusalOf,
}));

vi.mock("@/lib/operations/access-extension", () => ({
  assertRequestAccess: mocks.assertRequestAccess,
  withRequestAccessScope: async (fn: () => Promise<unknown>) => fn(),
}));

vi.mock("@/lib/providers/auth-state", () => ({
  markProviderNeedsReauth: mocks.markProviderNeedsReauth,
}));

vi.mock("@/lib/providers/analytics/gsc-search-analytics", () => ({
  createGscSearchAnalyticsSession: mocks.createSession,
}));

vi.mock("@/lib/schedules/sync-pauses", () => ({
  isProjectSyncPaused: mocks.isProjectSyncPaused,
}));

vi.mock("./aggregate", () => ({
  probeFreshness: mocks.probeFreshness,
}));

vi.mock("./credentials", () => ({
  assertRequestedProperty: (connected: string, requested: string) => {
    if (connected !== requested) throw new Error("mismatched property");
  },
  resolveSearchInsightsConnection: mocks.resolveConnection,
  SEARCH_INSIGHTS_SOURCE: "gsc",
}));

vi.mock("@/lib/db/prisma", () => {
  const tx = {
    $executeRaw: mocks.executeRaw,
    searchInsightsPropertyRegistry: { findFirst: mocks.registryFindFirst },
    searchAnalyticsAiDaily: {
      createMany: mocks.searchAnalyticsAiDailyCreateMany,
      deleteMany: mocks.searchAnalyticsAiDailyDeleteMany,
    },
    searchAnalyticsAiPageDaily: {
      createMany: mocks.searchAnalyticsAiPageDailyCreateMany,
      deleteMany: mocks.searchAnalyticsAiPageDailyDeleteMany,
    },
    searchAnalyticsRequestUsage: {
      update: mocks.requestUsageUpdate,
      updateMany: mocks.requestUsageUpdateMany,
    },
    searchAnalyticsSyncPartition: {
      createMany: mocks.syncPartitionCreateMany,
      deleteMany: mocks.syncPartitionDeleteMany,
      upsert: mocks.syncPartitionUpsert,
    },
  };
  return {
    prisma: {
      $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
      searchInsightsPropertyRegistry: tx.searchInsightsPropertyRegistry,
      searchAnalyticsImport: {
        findUnique: mocks.gscImportFindUnique,
      },
      searchAnalyticsRequestUsage: {
        create: mocks.requestUsageCreate,
        update: mocks.requestUsageUpdate,
      },
      searchAnalyticsSyncPartition: {
        findMany: mocks.syncPartitionFindMany,
      },
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.activationRefusalOf.mockResolvedValue(null);
  mocks.assertRequestAccess.mockResolvedValue(undefined);
  mocks.isProjectSyncPaused.mockResolvedValue(false);
  mocks.requestUsageCreate.mockResolvedValue({ id: "req_ai_1" });
  mocks.requestUsageUpdate.mockResolvedValue({});
  mocks.requestUsageUpdateMany.mockResolvedValue({});
  mocks.gscImportFindUnique.mockResolvedValue(null);
  mocks.syncPartitionFindMany.mockResolvedValue([]);
  mocks.probeFreshness.mockResolvedValue({
    availabilityBoundarySource: "metadata",
    newestFinalizedDate: "2026-05-20",
    probedAt: new Date("2026-05-22T00:00:00Z"),
  });
  mocks.fetchEnvelope.mockResolvedValue({ rows: [] });
  mocks.createSession.mockResolvedValue({
    fetchEnvelope: mocks.fetchEnvelope,
    property: "sc-domain:example.com",
  });
  mocks.resolveConnection.mockResolvedValue({
    connectionId: "conn_1",
    credentials: { apiKey: "refresh_token", login: "sc-domain:example.com" },
    property: "sc-domain:example.com",
  });
});

export { mocks };
