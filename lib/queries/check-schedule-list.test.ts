import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  checkSchedule: { findMany: vi.fn() },
  assignedCounts: vi.fn(),
  getDefaults: vi.fn(),
  keyword: { groupBy: vi.fn() },
  keywordTag: { findMany: vi.fn() },
  loadProviderChain: vi.fn(),
  maxUnitCost: vi.fn(),
  projectMarket: { findMany: vi.fn() },
  rankReads: vi.fn(),
  resolveDepth: vi.fn(),
  unitCost: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cost-estimate/project-estimate", () => ({
  maxUnitCostCentsFor: mocks.maxUnitCost,
  rankCheckReadsFor: mocks.rankReads,
  unitCostCentsFor: mocks.unitCost,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    checkSchedule: mocks.checkSchedule,
    keyword: {
      groupBy: (args: { _count?: object }) =>
        args._count ? mocks.assignedCounts(args) : mocks.keyword.groupBy(args),
    },
    keywordTag: mocks.keywordTag,
    project: {
      findUnique: vi.fn(async () => ({ restoreAlteredSerpResults: true })),
    },
    projectMarket: mocks.projectMarket,
  },
}));
vi.mock("@/lib/rank-check/provider-chain-loader", () => ({
  loadSerpProviderChain: mocks.loadProviderChain,
}));
vi.mock("@/lib/serp/constants", () => ({ resolveSerpDepth: mocks.resolveDepth }));
vi.mock("./workspace-request-data", () => ({ getRequestProjectDefaults: mocks.getDefaults }));

import { listCheckScheduleRows } from "./check-schedule-list";

describe("check schedule list query", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assignedCounts.mockResolvedValue([]);
    mocks.getDefaults.mockResolvedValue({ serpDepth: 20, timezone: "Europe/Madrid" });
    mocks.loadProviderChain.mockResolvedValue([
      {
        costPerCheckCents: 12,
        provider: "serpapi",
        rateContext: { entries: [], manualAmountCents: null },
      },
    ]);
    mocks.resolveDepth.mockReturnValue(20);
    mocks.unitCost.mockReturnValue(12);
    mocks.maxUnitCost.mockReturnValue(12);
    mocks.rankReads.mockReturnValue(1);
    mocks.keyword.groupBy.mockResolvedValue([]);
    mocks.keywordTag.findMany.mockResolvedValue([]);
    mocks.projectMarket.findMany.mockResolvedValue([{ locationId: "market_live" }]);
  });

  it("filters archive rows separately from current schedules", async () => {
    mocks.checkSchedule.findMany.mockResolvedValue([]);
    await listCheckScheduleRows("project_1", "archived");
    expect(mocks.checkSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: "project_1", archivedAt: { not: null } } }),
    );
    await listCheckScheduleRows("project_1");
    expect(mocks.checkSchedule.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { projectId: "project_1", archivedAt: null } }),
    );
  });

  it("derives row scope, cadence, and per-run cost from schedule data", async () => {
    mocks.checkSchedule.findMany.mockResolvedValue([
      {
        cronExpression: null,
        enabled: false,
        frequency: "weekly",
        isDefault: false,
        jitterMinutes: 15,
        _count: { keywords: 2 },
        id: "schedule_1",
        name: "Commercial weekly",
        providerPolicy: null,
        publicId: "sch_commercial",
        rankCheckRuns: [{ plannedFor: new Date("2026-09-07T04:00:00.000Z"), status: "blocked" }],
        serpDepth: null,
        timeOfDay: "06:00",
        timezone: null,
      },
    ]);
    mocks.keyword.groupBy.mockResolvedValue([
      { checkScheduleId: "schedule_1", device: "desktop", locationId: "es", text: "coffee beans" },
      { checkScheduleId: "schedule_1", device: "desktop", locationId: "fr", text: "coffee beans" },
    ]);
    mocks.keywordTag.findMany.mockResolvedValue([
      { keyword: { checkScheduleId: "schedule_1" }, tag: { name: "commercial" } },
      { keyword: { checkScheduleId: "schedule_1" }, tag: { name: "commercial" } },
    ]);

    await expect(listCheckScheduleRows("project_1")).resolves.toEqual([
      expect.objectContaining({
        keywordCount: 1,
        nextRunAt: "2026-09-07T04:00:00.000Z",
        blocked: true,
        timezone: "Europe/Madrid",
        memberDeviceCount: 1,
        memberMarketCount: 2,
        perRunCents: 24,
        sharedTag: "commercial",
        targetCount: 2,
        weekday: "Monday",
      }),
    ]);
    expect(mocks.loadProviderChain).toHaveBeenCalledWith("project_1", undefined);
    expect(mocks.maxUnitCost).toHaveBeenCalledWith(
      expect.objectContaining({ overrideCents: 12, providerId: "serpapi" }),
      20,
    );
    expect(mocks.checkSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.not.objectContaining({ keywords: expect.anything() }),
      }),
    );
    expect(mocks.keyword.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ by: ["checkScheduleId", "device", "locationId", "text"] }),
    );
  });

  it("prices a scheduled run at the most its checks can cost", async () => {
    mocks.checkSchedule.findMany.mockResolvedValue([
      {
        cronExpression: null,
        enabled: true,
        frequency: "daily",
        isDefault: false,
        jitterMinutes: 15,
        _count: { keywords: 2 },
        id: "schedule_1",
        name: "Daily double-read",
        providerPolicy: null,
        publicId: "sch_double",
        rankCheckRuns: [],
        serpDepth: null,
        timeOfDay: "06:00",
        timezone: null,
      },
    ]);
    mocks.keyword.groupBy.mockResolvedValue([
      { checkScheduleId: "schedule_1", device: "desktop", locationId: "es", text: "coffee beans" },
      { checkScheduleId: "schedule_1", device: "desktop", locationId: "fr", text: "coffee beans" },
    ]);
    // One read costs 12 cents; a check that may be read twice is shown at its 24-cent maximum.
    mocks.maxUnitCost.mockReturnValue(24);
    mocks.rankReads.mockReturnValue(2);

    await expect(listCheckScheduleRows("project_1")).resolves.toEqual([
      expect.objectContaining({ perRunCents: 48, targetCount: 2 }),
    ]);
  });

  it("keeps a paused schedule estimate when it has no planned run", async () => {
    mocks.checkSchedule.findMany.mockResolvedValue([
      {
        cronExpression: null,
        enabled: false,
        frequency: "weekly",
        isDefault: false,
        jitterMinutes: 15,
        _count: { keywords: 1 },
        id: "schedule_1",
        name: "Paused weekly",
        providerPolicy: null,
        publicId: "sch_paused",
        rankCheckRuns: [],
        serpDepth: null,
        timeOfDay: "06:00",
        timezone: "Europe/Madrid",
      },
    ]);
    mocks.keyword.groupBy.mockResolvedValue([
      { checkScheduleId: "schedule_1", device: "desktop", locationId: "es", text: "coffee beans" },
    ]);

    await expect(listCheckScheduleRows("project_1")).resolves.toEqual([
      expect.objectContaining({
        dayOfMonth: null,
        nextRunAt: null,
        blocked: false,
        perRunCents: 12,
        weekday: null,
      }),
    ]);
  });

  it("counts and prices only runnable schedule members", async () => {
    const schedule = {
      cronExpression: null,
      enabled: true,
      frequency: "daily",
      isDefault: false,
      jitterMinutes: 15,
      id: "schedule_1",
      name: "Runnable daily",
      providerPolicy: null,
      publicId: "sch_runnable",
      rankCheckRuns: [],
      serpDepth: null,
      timeOfDay: "06:00",
      timezone: "Europe/Madrid",
    };
    mocks.checkSchedule.findMany.mockImplementation(({ select }) =>
      Promise.resolve([
        {
          ...schedule,
          _count: {
            keywords:
              typeof select._count.select.keywords === "object" &&
              "where" in select._count.select.keywords
                ? 1
                : 3,
          },
        },
      ]),
    );
    mocks.keyword.groupBy.mockImplementation(({ where }) =>
      Promise.resolve(
        where.archivedAt === null
          ? [
              {
                checkScheduleId: "schedule_1",
                device: "desktop",
                locationId: "market_live",
                text: "live keyword",
              },
            ]
          : [
              {
                checkScheduleId: "schedule_1",
                device: "desktop",
                locationId: "market_live",
                text: "live keyword",
              },
              {
                checkScheduleId: "schedule_1",
                device: "desktop",
                locationId: "market_live",
                text: "archived keyword",
              },
              {
                checkScheduleId: "schedule_1",
                device: "desktop",
                locationId: "market_paused",
                text: "paused keyword",
              },
            ],
      ),
    );

    await expect(listCheckScheduleRows("project_1")).resolves.toEqual([
      expect.objectContaining({ keywordCount: 1, perRunCents: 12, targetCount: 1 }),
    ]);
    expect(mocks.projectMarket.findMany).toHaveBeenCalledWith({
      select: { locationId: true },
      where: { projectId: "project_1", status: "active" },
    });
  });

  it("projects quota operations per scheduled run and keeps unavailable providers unknown", async () => {
    mocks.checkSchedule.findMany.mockResolvedValue([
      {
        cronExpression: null,
        enabled: true,
        frequency: "daily",
        isDefault: false,
        jitterMinutes: 15,
        _count: { keywords: 2 },
        id: "schedule_1",
        name: "Daily",
        providerPolicy: null,
        publicId: "sch_daily",
        rankCheckRuns: [],
        serpDepth: 20,
        timeOfDay: "06:00",
        timezone: "Europe/Madrid",
      },
    ]);
    mocks.keyword.groupBy.mockResolvedValue([
      { checkScheduleId: "schedule_1", device: "desktop", locationId: "es", text: "coffee beans" },
      { checkScheduleId: "schedule_1", device: "desktop", locationId: "fr", text: "coffee beans" },
    ]);
    mocks.keywordTag.findMany.mockResolvedValue([]);

    const [quota] = await listCheckScheduleRows("project_1");
    expect(quota).toEqual(
      expect.objectContaining({
        nativeEstimate: { providerId: "serpapi", quantity: 4, unit: "units", unknownTargets: 0 },
        targetCount: 2,
      }),
    );

    mocks.loadProviderChain.mockResolvedValue([
      {
        costPerCheckCents: null,
        provider: "unrecognized",
        rateContext: { entries: [], manualAmountCents: null },
      },
    ]);
    const [unknown] = await listCheckScheduleRows("project_1");
    expect(unknown?.nativeEstimate).toMatchObject({
      quantity: null,
      unit: null,
      unknownTargets: 2,
    });
  });

  it("labels weekly and monthly schedules from their persisted calendar cron", async () => {
    mocks.checkSchedule.findMany.mockResolvedValue([
      {
        cronExpression: "0 6 * * 5",
        enabled: true,
        frequency: "weekly",
        isDefault: false,
        jitterMinutes: 15,
        _count: { keywords: 0 },
        keywords: [],
        name: "Friday",
        providerPolicy: null,
        publicId: "sch_friday",
        rankCheckRuns: [],
        serpDepth: null,
        timeOfDay: "06:00",
        timezone: "Europe/Madrid",
      },
      {
        cronExpression: "0 6 15 * *",
        enabled: true,
        frequency: "monthly",
        isDefault: false,
        jitterMinutes: 15,
        _count: { keywords: 0 },
        keywords: [],
        name: "Mid-month",
        providerPolicy: null,
        publicId: "sch_midmonth",
        rankCheckRuns: [],
        serpDepth: null,
        timeOfDay: "06:00",
        timezone: "Europe/Madrid",
      },
    ]);

    await expect(listCheckScheduleRows("project_1")).resolves.toEqual([
      expect.objectContaining({ weekday: "Friday" }),
      expect.objectContaining({ dayOfMonth: 15 }),
    ]);
  });
});
