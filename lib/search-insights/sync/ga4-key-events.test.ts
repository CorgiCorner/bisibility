import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requestAccess = vi.hoisted(() => ({
  assertOperationAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertOperationAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
  assertRequestAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertRequestAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
}));
vi.mock("@/lib/operations/access-extension", () => ({
  ...requestAccess,
  withRequestAccessScope: <T>(run: () => Promise<T>) => run(),
}));
beforeEach(() => {
  for (const check of Object.values(requestAccess)) check.mockReset();
});

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  readConfigured: vi.fn(),
  resolveConnection: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    project: { findMany: mocks.findMany },
    searchAnalyticsImport: { update: mocks.update },
  },
}));
vi.mock("@/lib/providers/analytics/ga4-admin", () => ({
  readGa4KeyEventsConfigured: mocks.readConfigured,
}));
vi.mock("@/lib/search-insights/sync/sessions-credentials", () => ({
  ORGANIC_SESSIONS_SOURCE: "ga4",
  resolveOrganicSessionsConnection: mocks.resolveConnection,
}));

const { cacheGa4KeyEventsConfiguration, cacheGa4KeyEventsConfigurationsForAllProjects } =
  await import("./ga4-key-events");

const input = {
  credentials: { apiKey: "refresh_token", login: "123456789" },
  now: new Date("2026-09-02T10:15:00.000Z"),
  projectId: "project_1",
  property: "123456789",
};

describe("GA4 key events configuration cache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue(undefined);
  });

  it("skips a key-event refresh without request access and keeps processing the next project", async () => {
    const access = requestAccess.assertRequestAccess.mockRejectedValueOnce(
      new OperationAccessDeniedError({ reason: "activation_required" }),
    );
    mocks.findMany.mockResolvedValue([{ id: "free_project" }, { id: "project_1" }]);
    mocks.resolveConnection.mockResolvedValue({
      credentials: input.credentials,
      property: input.property,
    });
    mocks.readConfigured.mockResolvedValue(true);
    await cacheGa4KeyEventsConfigurationsForAllProjects(input.now);
    expect(mocks.readConfigured).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        where: {
          projectId_property_source: {
            projectId: "project_1",
            property: input.property,
            source: "ga4",
          },
        },
      }),
    );
    access.mockRestore();
  });

  it("stores a known configuration with the check timestamp", async () => {
    mocks.readConfigured.mockResolvedValue(true);

    await expect(cacheGa4KeyEventsConfiguration(input)).resolves.toBe(true);

    expect(mocks.update).toHaveBeenCalledWith({
      data: {
        keyEventsCheckedAt: input.now,
        keyEventsConfigured: true,
      },
      where: {
        projectId_property_source: {
          projectId: "project_1",
          property: "123456789",
          source: "ga4",
        },
      },
    });
  });

  it.each([true, false])("keeps a cached %s value when listing is unknown", async (cached) => {
    const stored = {
      keyEventsCheckedAt: new Date("2026-09-01T10:15:00.000Z"),
      keyEventsConfigured: cached,
    };
    mocks.readConfigured.mockResolvedValue(null);
    mocks.update.mockImplementation(async ({ data }) => Object.assign(stored, data));

    await expect(cacheGa4KeyEventsConfiguration(input)).resolves.toBeNull();

    expect(mocks.update).not.toHaveBeenCalled();
    expect(stored).toEqual({
      keyEventsCheckedAt: new Date("2026-09-01T10:15:00.000Z"),
      keyEventsConfigured: cached,
    });
  });

  it("lists once for each project in the scheduled sessions sweep", async () => {
    mocks.findMany.mockResolvedValue([{ id: "project_1" }]);
    mocks.resolveConnection.mockResolvedValue({
      credentials: input.credentials,
      property: input.property,
    });
    mocks.readConfigured.mockResolvedValue(false);

    await cacheGa4KeyEventsConfigurationsForAllProjects(input.now);

    expect(mocks.readConfigured).toHaveBeenCalledTimes(1);
    expect(mocks.readConfigured).toHaveBeenCalledWith(input.credentials);
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });
});
