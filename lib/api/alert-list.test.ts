import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAlertDeliveryOutcomes } from "./alert-delivery-outcomes";
import {
  getAlertFeedStats,
  listTriggeredAlertFeedViews,
  listTriggeredAlertViews,
} from "./alert-list";

const mocks = vi.hoisted(() => ({
  cacheEntries: new Map<unknown, Map<string, unknown>>(),
  prisma: {
    $queryRaw: vi.fn(),
    deliveryAttempt: { findMany: vi.fn() },
    keyword: { findMany: vi.fn() },
    projectDefaults: { findUnique: vi.fn() },
    triggeredAlert: { findMany: vi.fn() },
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("react", () => ({
  cache:
    (fn: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) => {
      let entries = mocks.cacheEntries.get(fn);
      if (!entries) {
        entries = new Map();
        mocks.cacheEntries.set(fn, entries);
      }
      const key = JSON.stringify(args);
      if (!entries.has(key)) entries.set(key, fn(...args));
      return entries.get(key);
    },
}));

describe("alert feed window", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-15T12:00:00.000Z"));
    mocks.cacheEntries.clear();
    mocks.prisma.$queryRaw.mockResolvedValue([
      { firedInWindowCount: 0n, snoozedInWindowCount: 0n, totalCount: 0n },
    ]);
    mocks.prisma.keyword.findMany.mockResolvedValue([
      { id: "keyword_1", schedule: null, tags: [], text: "rank tracker" },
    ]);
    mocks.prisma.projectDefaults.findUnique.mockResolvedValue(null);
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([]);
    mocks.prisma.deliveryAttempt.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("loads unbounded evidence for only the selected alerts, retaining every email recipient", async () => {
    mocks.prisma.deliveryAttempt.findMany.mockResolvedValue(
      ["sent", "sent", "sent", "failed"].map((status, index) => ({
        id: `attempt_${index}`,
        triggeredAlertId: "alert_1",
        channel: "email",
        status,
        acceptedCount: null,
        failedCount: null,
        unknownCount: null,
        webhookEndpointId: null,
      })),
    );
    const evidence = await loadAlertDeliveryOutcomes(["alert_1"]);
    expect(evidence.get("alert_1")).toEqual([
      { channel: "email", status: "sent" },
      { channel: "email", status: "sent" },
      { channel: "email", status: "sent" },
      { channel: "email", status: "failed" },
    ]);
    const query = mocks.prisma.deliveryAttempt.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ triggeredAlertId: { in: ["alert_1"] } });
    expect(query).not.toHaveProperty("take");
    expect(query.orderBy).toEqual([{ attemptedAt: "desc" }, { id: "desc" }]);
  });

  it("reduces recovered retries by endpoint and conservatively retains missing identities", async () => {
    mocks.prisma.deliveryAttempt.findMany.mockResolvedValue(
      [
        { id: "new", status: "sent", webhookEndpointId: "endpoint_1" },
        { id: "other", status: "unknown", webhookEndpointId: "endpoint_2" },
        { id: "old", status: "failed", webhookEndpointId: "endpoint_1" },
        { id: "deleted-new", status: "sent", webhookEndpointId: null },
        { id: "deleted-old", status: "unknown", webhookEndpointId: null },
      ].map((row) => ({
        ...row,
        triggeredAlertId: "alert_1",
        channel: "webhook",
        acceptedCount: null,
        failedCount: null,
        unknownCount: null,
      })),
    );
    expect((await loadAlertDeliveryOutcomes(["alert_1"])).get("alert_1")).toEqual([
      { channel: "webhook", status: "sent" },
      { channel: "webhook", status: "unknown" },
      { channel: "webhook", status: "sent" },
      { channel: "webhook", status: "unknown" },
    ]);
  });

  it("does not query unscoped delivery evidence for an empty feed", async () => {
    expect(await loadAlertDeliveryOutcomes([])).toEqual(new Map());
    expect(mocks.prisma.deliveryAttempt.findMany).not.toHaveBeenCalled();
  });

  it("includes an alert from 47 hours ago and excludes one from 49 hours ago", async () => {
    await listTriggeredAlertViews("project_1");

    const query = mocks.prisma.triggeredAlert.findMany.mock.calls[0]?.[0];
    const windowStart = query.where.firedAt.gte as Date;
    const alertAt47Hours = new Date(Date.now() - 47 * 60 * 60 * 1000);
    const alertAt49Hours = new Date(Date.now() - 49 * 60 * 60 * 1000);

    expect(alertAt47Hours.getTime()).toBeGreaterThanOrEqual(windowStart.getTime());
    expect(alertAt49Hours.getTime()).toBeLessThan(windowStart.getTime());
    expect(windowStart).toEqual(new Date("2026-07-13T12:00:00.000Z"));
  });

  it("maps delivery state and recent channel attempts into the alert view", async () => {
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([
      {
        afterPosition: 14,
        beforePosition: 8,
        deliveryAttempts: [
          {
            attemptedAt: new Date("2026-07-15T11:55:00.000Z"),
            channel: "webhook",
            error: "Webhook endpoint rate limited.",
            id: "attempt_1",
            status: "failed",
            webhookEndpoint: {
              description: "Primary alerts",
              publicId: "we_abcdefghijklmnopqrstuvwx",
              url: "https://hooks.example.com/alerts",
            },
            webhookEndpointId: "webhook_1",
          },
        ],
        deliveryState: "dead_letter",
        firedAt: new Date("2026-07-15T11:54:00.000Z"),
        id: "alert_1",
        keyword: {
          device: "desktop",
          locationRef: { displayName: "United States" },
        },
        keywordId: "keyword_1",
        subjectKind: "keyword",
        payload: null,
        publicId: "al_abcdefghijklmnopqrstuvwx",
        rule: {
          conditionType: "exits_top_n",
          name: "Slipped",
          projectId: "project_1",
          severity: "urgent",
        },
        status: "firing",
      },
    ]);

    await expect(listTriggeredAlertViews("project_1")).resolves.toEqual([
      expect.objectContaining({
        deliveryAttempts: [
          expect.objectContaining({
            channel: "webhook",
            status: "failed",
            webhookEndpointId: "we_abcdefghijklmnopqrstuvwx",
            webhookEndpointLabel: "Primary alerts",
            when: "5m ago",
          }),
        ],
        deliveryState: "dead_letter",
      }),
    ]);
    expect(mocks.prisma.triggeredAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          deliveryAttempts: {
            include: {
              webhookEndpoint: { select: { description: true, publicId: true, url: true } },
            },
            orderBy: { attemptedAt: "desc" },
            take: 3,
          },
        }),
      }),
    );
  });

  it("loads the property event for app history and omits it from the legacy list", async () => {
    const evidence = {
      condition: "ai_search_metric_change",
      direction: "drop",
      metric: "clicks",
      thresholdPct: 25,
      windowDays: 7,
      current: { start: "2026-07-06", end: "2026-07-12" },
      previous: { start: "2026-06-29", end: "2026-07-05" },
      matchingItemCount: 123,
      storedItemCount: 123,
      capHit: false,
      version: 3,
    };
    const pages = Array.from({ length: 8 }, (_, index) => ({
      later: 150,
      earlier: 200,
      page: `https://example.com/${index}`,
    }));
    const subject = {
      key: "sc-domain:example.com",
      kind: "search_property",
      occurrence: "2026-07-12",
      scope: "web",
    };
    const propertyAlert = {
      beforePosition: null,
      afterPosition: null,
      deliveryAttempts: [],
      deliveryState: "digested",
      firedAt: new Date("2026-07-15T11:54:00.000Z"),
      id: "alert_1",
      keyword: null,
      keywordId: null,
      occurrenceKey: subject.occurrence,
      payload: evidence,
      publicId: "al_abcdefghijklmnopqrstuvwx",
      rankCheckId: null,
      rule: {
        changePct: 25,
        conditionType: "ai_search_metric_change",
        name: "AI Search",
        severity: "warning",
      },
      status: "firing",
      subjectKey: subject.key,
      subjectKind: subject.kind,
      subjectScope: subject.scope,
    };
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([
      propertyAlert,
      // A kind written by a newer release is skipped, never shown as a keyword event.
      { ...propertyAlert, id: "alert_2", subjectKind: "social_profile" },
    ]);
    mocks.prisma.$queryRaw.mockResolvedValueOnce(
      pages.map((page) => ({ ...page, alertId: propertyAlert.id })),
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(listTriggeredAlertFeedViews("project_1")).resolves.toEqual([
        expect.objectContaining({
          device: null,
          keyword: null,
          subjectEvent: {
            conditionType: "ai_search_metric_change",
            evidence: { ...evidence, pages },
            subject,
          },
        }),
      ]);
      expect(logged).toHaveBeenCalledOnce();
      expect(mocks.prisma.$queryRaw).toHaveBeenCalledOnce();
    } finally {
      logged.mockRestore();
    }
    await expect(listTriggeredAlertViews("project_1")).resolves.toEqual([]);
  });

  it("keeps a triggered event's stored severity after its rule is later edited", async () => {
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([
      {
        afterPosition: 14,
        beforePosition: 8,
        deliveryAttempts: [],
        deliveryState: "delivered",
        firedAt: new Date("2026-07-15T11:54:00.000Z"),
        id: "alert_1",
        keyword: {
          device: "desktop",
          locationId: "location_1",
          locationRef: { displayName: "United States", languageLabel: null },
        },
        keywordId: "keyword_1",
        subjectKind: "keyword",
        payload: { severity: "urgent" },
        publicId: "al_abcdefghijklmnopqrstuvwx",
        rule: {
          changePct: null,
          competitorDomain: null,
          conditionType: "threshold",
          dropPositions: null,
          name: "Threshold",
          projectId: "project_1",
          serpFeature: null,
          severity: "warning",
          thresholdPosition: 10,
          topN: null,
        },
        status: "firing",
      },
    ]);

    await expect(listTriggeredAlertFeedViews("project_1")).resolves.toEqual([
      expect.objectContaining({
        feedMeta: expect.objectContaining({ severity: "urgent" }),
        severity: "urgent",
      }),
    ]);
  });

  it("uses the endpoint URL and deleted fallback when no description is available", async () => {
    const baseAlert = {
      afterPosition: 14,
      beforePosition: 8,
      deliveryState: "delivered",
      firedAt: new Date("2026-07-15T11:54:00.000Z"),
      id: "alert_1",
      keyword: {
        device: "desktop",
        locationRef: { displayName: "United States" },
      },
      keywordId: "keyword_1",
      subjectKind: "keyword",
      payload: null,
      publicId: "al_abcdefghijklmnopqrstuvwx",
      rule: {
        conditionType: "exits_top_n",
        name: "Slipped",
        projectId: "project_1",
        severity: "urgent",
      },
      status: "firing",
    };
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([
      {
        ...baseAlert,
        deliveryAttempts: [
          {
            attemptedAt: new Date("2026-07-15T11:55:00.000Z"),
            channel: "webhook",
            error: null,
            id: "attempt_url",
            status: "sent",
            webhookEndpoint: {
              description: null,
              publicId: "we_abcdefghijklmnopqrstuvwx",
              url: "https://hooks.example.com/alerts",
            },
            webhookEndpointId: "webhook_1",
          },
          {
            attemptedAt: new Date("2026-07-15T11:54:30.000Z"),
            channel: "webhook",
            error: null,
            id: "attempt_deleted",
            status: "sent",
            webhookEndpoint: null,
            webhookEndpointId: null,
          },
        ],
      },
    ]);

    const [alert] = await listTriggeredAlertViews("project_1");

    expect(alert.deliveryAttempts.map((attempt) => attempt.webhookEndpointLabel)).toEqual([
      "https://hooks.example.com/alerts",
      "Deleted endpoint",
    ]);
  });

  it("does not expose raw triggered-alert or delivery-attempt identifiers", async () => {
    const rawAlert = "clx0123456789abcdefghijklm";
    const rawAttempt = "clx1123456789abcdefghijklm";
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([
      {
        afterPosition: 14,
        beforePosition: 8,
        deliveryAttempts: [
          {
            attemptedAt: new Date("2026-07-15T11:55:00.000Z"),
            channel: "webhook",
            error: null,
            id: rawAttempt,
            status: "sent",
            webhookEndpoint: {
              description: "Primary alerts",
              publicId: "we_abcdefghijklmnopqrstuvwx",
              url: "https://hooks.example.com/alerts",
            },
            webhookEndpointId: "webhook_1",
          },
        ],
        deliveryState: "delivered",
        firedAt: new Date("2026-07-15T11:54:00.000Z"),
        id: rawAlert,
        keyword: {
          device: "desktop",
          locationRef: { displayName: "United States" },
        },
        keywordId: "keyword_1",
        subjectKind: "keyword",
        payload: null,
        publicId: "al_abcdefghijklmnopqrstuvwx",
        rule: {
          conditionType: "exits_top_n",
          name: "Slipped",
          projectId: "project_1",
          severity: "urgent",
        },
        status: "firing",
      },
    ]);

    const [alert] = await listTriggeredAlertViews("project_1");

    expect(alert.id).toBe("al_abcdefghijklmnopqrstuvwx");
    expect(alert.deliveryAttempts[0]).not.toHaveProperty("id");
    expect(JSON.stringify(alert)).not.toContain(rawAlert);
    expect(JSON.stringify(alert)).not.toContain(rawAttempt);
  });

  it("selects trusted location metadata and maps location and device from it", async () => {
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([
      {
        afterPosition: 14,
        beforePosition: 8,
        deliveryAttempts: [],
        deliveryState: "delivered",
        firedAt: new Date("2026-07-15T11:54:00.000Z"),
        id: "alert_1",
        keyword: {
          device: "mobile",
          locationRef: { displayName: "Warsaw, Poland" },
        },
        keywordId: "keyword_1",
        subjectKind: "keyword",
        payload: null,
        publicId: "al_abcdefghijklmnopqrstuvwx",
        rule: {
          conditionType: "exits_top_n",
          name: "Slipped",
          projectId: "project_1",
          severity: "urgent",
        },
        status: "firing",
      },
    ]);

    const [alert] = await listTriggeredAlertViews("project_1");

    expect(mocks.prisma.triggeredAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          keyword: {
            select: {
              device: true,
              locationId: true,
              locationRef: { select: { displayName: true, languageLabel: true } },
            },
          },
        }),
      }),
    );
    expect(alert.location).toBe("Warsaw, Poland");
    expect(alert.device).toBe("mobile");
  });

  it("counts fired alerts independently from the visible snooze filter", async () => {
    mocks.prisma.$queryRaw.mockResolvedValue([
      { firedInWindowCount: 4n, snoozedInWindowCount: 2n, totalCount: 9n },
    ]);

    await expect(getAlertFeedStats("project_1")).resolves.toEqual({
      firedInWindowCount: 4,
      snoozedInWindowCount: 2,
      snoozedAlertIds: [],
      unacknowledgedCount: 0,
      totalCount: 9,
    });
    expect(mocks.prisma.$queryRaw).toHaveBeenCalledOnce();
    expect(mocks.prisma.$queryRaw.mock.calls[0]?.slice(1)).toEqual([
      new Date("2026-07-13T12:00:00.000Z"),
      new Date("2026-07-13T12:00:00.000Z"),
      new Date("2026-07-15T12:00:00.000Z"),
      new Date("2026-07-13T12:00:00.000Z"),
      new Date("2026-07-15T12:00:00.000Z"),
      "project_1",
    ]);
  });
});
