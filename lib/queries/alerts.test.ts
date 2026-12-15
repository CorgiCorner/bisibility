import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAlertsView } from "./alerts";

const mocks = vi.hoisted(() => ({
  cacheEntries: new Map<unknown, Map<string, unknown>>(),
  prisma: {
    alertRule: { findMany: vi.fn() },
    competitor: { findMany: vi.fn().mockResolvedValue([]) },
    slackConnection: { findUnique: vi.fn().mockResolvedValue(null) },
    searchInsightsPropertyRegistry: { findMany: vi.fn().mockResolvedValue([]) },
    keyword: { findMany: vi.fn() },
    projectDefaults: { findUnique: vi.fn() },
    projectMarket: { findMany: vi.fn() },
    tag: { findMany: vi.fn() },
    triggeredAlert: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
    webhookEndpoint: { findMany: vi.fn() },
  },
  requireReadableProject: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("./_auth", () => ({ requireReadableProject: mocks.requireReadableProject }));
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

describe("getAlertsView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cacheEntries.clear();
    mocks.requireReadableProject.mockResolvedValue({
      project: {
        domain: "example.com",
        id: "project_1",
        name: "Example",
        publicId: "prj_abcdefghijklmnopqrstuvwx",
      },
    });
    mocks.prisma.alertRule.findMany.mockResolvedValue([]);
    mocks.prisma.competitor.findMany.mockResolvedValue([]);
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([]);
    mocks.prisma.keyword.findMany.mockResolvedValue([]);
    mocks.prisma.projectDefaults.findUnique.mockResolvedValue(null);
    mocks.prisma.projectMarket.findMany.mockResolvedValue([]);
    mocks.prisma.tag.findMany.mockResolvedValue([]);
    mocks.prisma.user.findMany.mockResolvedValue([]);
    mocks.prisma.webhookEndpoint.findMany.mockResolvedValue([]);
  });

  it("hides alerts that are actively snoozed", async () => {
    await getAlertsView("prj_abcdefghijklmnopqrstuvwx");

    expect(mocks.prisma.triggeredAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: expect.any(Date) } }],
          rule: { projectId: "project_1" },
        }),
      }),
    );
  });

  it("includes the readable project domain in alert targets", async () => {
    const view = await getAlertsView("prj_abcdefghijklmnopqrstuvwx");

    expect(view.targets.projectDomain).toBe("example.com");
  });

  it("includes project webhook targets and the active private-network policy", async () => {
    mocks.prisma.webhookEndpoint.findMany.mockResolvedValue([
      {
        createdAt: new Date(),
        deliveryAttempts: [],
        description: "CI sink",
        enabled: true,
        id: "endpoint_1",
        lastDeliveryAt: new Date("2026-07-25T12:00:00.000Z"),
        publicId: "we_abcdefghijklmnopqrstuvwx",
        updatedAt: new Date(),
        url: "https://example.com/alerts",
      },
    ]);

    const view = await getAlertsView("prj_abcdefghijklmnopqrstuvwx");

    expect(view.targets.webhookEndpoints).toEqual([
      {
        deliveryAttempts: [],
        description: "CI sink",
        enabled: true,
        id: "we_abcdefghijklmnopqrstuvwx",
        lastDeliveryAt: "2026-07-25T12:00:00.000Z",
        url: "https://example.com/alerts",
      },
    ]);
    expect(view.targets.webhookPrivateNetworkAllowed).toBe(false);
  });

  it("loads bounded endpoint history with the fired and digest events for each subject", async () => {
    mocks.prisma.webhookEndpoint.findMany.mockResolvedValue([
      {
        createdAt: new Date(),
        deliveryAttempts: [
          {
            attemptedAt: new Date("2026-07-25T12:01:00.000Z"),
            error: "Webhook failed with status 500.",
            id: "attempt_1",
            status: "failed",
            triggeredAlert: { rankCheck: { trigger: "scheduled" }, subjectKind: "keyword" },
          },
          {
            attemptedAt: new Date("2026-07-25T12:00:00.000Z"),
            error: null,
            id: "attempt_2",
            status: "sent",
            triggeredAlert: { rankCheck: { trigger: "manual" }, subjectKind: "keyword" },
          },
          {
            attemptedAt: new Date("2026-07-25T11:59:00.000Z"),
            error: null,
            id: "attempt_3",
            status: "sent",
            triggeredAlert: {
              deliveryState: "digested",
              digestSubmissionStarted: true,
              rankCheck: null,
              subjectKind: "search_property",
            },
          },
          {
            attemptedAt: new Date("2026-07-25T11:58:00.000Z"),
            error: "Webhook failed with status 500.",
            id: "attempt_4",
            status: "failed",
            triggeredAlert: {
              deliveryState: "dead_letter",
              digestSubmissionStarted: true,
              rankCheck: null,
              subjectKind: "search_property",
            },
          },
          {
            attemptedAt: new Date("2026-07-25T11:57:00.000Z"),
            error: null,
            id: "attempt_5",
            status: "sent",
            triggeredAlert: {
              deliveryState: "delivered",
              digestSubmissionStarted: false,
              rankCheck: null,
              subjectKind: "search_property",
            },
          },
        ],
        description: null,
        enabled: true,
        id: "endpoint_1",
        lastDeliveryAt: new Date("2026-07-25T12:00:00.000Z"),
        publicId: "we_abcdefghijklmnopqrstuvwx",
        updatedAt: new Date(),
        url: "https://example.com/alerts",
      },
    ]);

    const view = await getAlertsView("prj_abcdefghijklmnopqrstuvwx");

    expect(mocks.prisma.webhookEndpoint.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          deliveryAttempts: expect.objectContaining({ take: 10 }),
        }),
      }),
    );
    expect(view.targets.webhookEndpoints?.[0]?.deliveryAttempts).toEqual([
      expect.objectContaining({ event: "alert.digest", status: "failed" }),
      expect.objectContaining({ event: "alert.fired", status: "sent" }),
      expect.objectContaining({ event: "alert.subject.digest", status: "sent" }),
      expect.objectContaining({ event: "alert.subject.digest", status: "failed" }),
      expect.objectContaining({ event: "alert.subject.fired", status: "sent" }),
    ]);
    expect(view.targets.webhookEndpoints?.[0]?.deliveryAttempts?.[0]).not.toHaveProperty("id");
    expect(JSON.stringify(view.targets.webhookEndpoints)).not.toContain("attempt_1");
    expect(JSON.stringify(view.targets.webhookEndpoints)).not.toContain("attempt_2");
  });

  it("computes a depth-conflict badge model from targeted keyword depth", async () => {
    mocks.prisma.alertRule.findMany.mockResolvedValue([
      {
        changePct: null,
        channels: [],
        competitorDomain: null,
        conditionType: "exits_top_n",
        dropPositions: null,
        enabled: true,
        id: "rule_1",
        name: "Exit top 50",
        markets: [
          {
            projectMarket: { publicId: "pmkt_abcdefghijklmnopqrstuvwx" },
          },
        ],
        publicId: "alr_abcdefghijklmnopqrstuvwx",
        recipients: [],
        serpFeature: null,
        targetType: "keyword",
        targets: [
          {
            keyword: { publicId: "kw_abcdefghijklmnopqrstuvwx" },
            keywordId: "keyword_1",
            tag: null,
            tagId: null,
          },
        ],
        thresholdPosition: null,
        topN: 50,
        triggered: [],
      },
    ]);
    mocks.prisma.keyword.findMany.mockResolvedValue([
      {
        id: "keyword_1",
        publicId: "kw_abcdefghijklmnopqrstuvwx",
        schedule: { serpDepth: 20 },
        tags: [],
        text: "rank tracker",
      },
    ]);
    mocks.prisma.projectDefaults.findUnique.mockResolvedValue({ serpDepth: 100 });

    const view = await getAlertsView("prj_abcdefghijklmnopqrstuvwx");

    expect(view.rules[0]?.depthConflict).toEqual({ threshold: 50, trackedDepth: 20 });
    expect(view.rules[0]?.marketIds).toEqual(["pmkt_abcdefghijklmnopqrstuvwx"]);
    expect(view.rules[0]?.targetIds).toEqual(["kw_abcdefghijklmnopqrstuvwx"]);
  });

  it("maps all client-selectable alert targets to typed public IDs", async () => {
    mocks.prisma.keyword.findMany.mockResolvedValue([
      {
        id: "keyword_1",
        publicId: "kw_abcdefghijklmnopqrstuvwx",
        schedule: null,
        tags: [
          {
            tag: { publicId: "tag_abcdefghijklmnopqrstuvwx" },
            tagId: "tag_1",
          },
        ],
        text: "rank tracker",
      },
    ]);
    mocks.prisma.tag.findMany.mockResolvedValue([
      {
        id: "tag_1",
        name: "Product",
        publicId: "tag_abcdefghijklmnopqrstuvwx",
      },
    ]);
    mocks.prisma.user.findMany.mockResolvedValue([
      {
        email: "owner@example.com",
        id: "user_1",
        name: "Owner",
        publicId: "usr_abcdefghijklmnopqrstuvwx",
      },
    ]);
    mocks.prisma.projectMarket.findMany.mockResolvedValue([
      {
        id: "project_market_1",
        location: {
          canonicalKey: "ES@es",
          displayName: "Spain",
          languageLabel: "Spanish",
        },
        publicId: "pmkt_abcdefghijklmnopqrstuvwx",
      },
    ]);

    const view = await getAlertsView("prj_abcdefghijklmnopqrstuvwx");

    expect(view.targets.keywords).toEqual([
      { id: "kw_abcdefghijklmnopqrstuvwx", label: "rank tracker" },
    ]);
    expect(view.targets.tags).toEqual([{ id: "tag_abcdefghijklmnopqrstuvwx", label: "Product" }]);
    expect(view.targets.members).toEqual([
      {
        id: "usr_abcdefghijklmnopqrstuvwx",
        label: "Owner (owner@example.com)",
      },
    ]);
    expect(view.targets.markets).toEqual([
      {
        canonicalKey: "ES@es",
        id: "pmkt_abcdefghijklmnopqrstuvwx",
        label: "Spain / Spanish",
      },
    ]);
  });

  it("shares one keyword projection across rules, feed, and target options", async () => {
    await getAlertsView("prj_abcdefghijklmnopqrstuvwx");

    expect(mocks.prisma.keyword.findMany).toHaveBeenCalledOnce();
    expect(mocks.prisma.projectDefaults.findUnique).toHaveBeenCalledOnce();
  });

  it("applies trusted market and severity facets before loading alert rows", async () => {
    mocks.prisma.projectMarket.findMany.mockResolvedValue([
      {
        location: { canonicalKey: "ES@es", displayName: "Malaga core", languageLabel: "Spanish" },
        locationId: "location_malaga",
        publicId: "pmkt_abcdefghijklmnopqrstuvwx",
      },
    ]);

    await getAlertsView("prj_abcdefghijklmnopqrstuvwx", {
      f: ["market:pmkt_abcdefghijklmnopqrstuvwx", "severity:urgent"],
    });

    expect(mocks.prisma.triggeredAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            { keyword: { locationId: { in: ["location_malaga"] } } },
            { rule: { severity: { in: ["urgent"] } } },
          ]),
        }),
      }),
    );
  });

  it("does not reflect a removed or cross-project market as a selected feed scope", async () => {
    mocks.prisma.projectMarket.findMany.mockResolvedValue([
      {
        location: { canonicalKey: "ES@es", displayName: "Malaga core", languageLabel: "Spanish" },
        locationId: "location_malaga",
        publicId: "pmkt_abcdefghijklmnopqrstuvwx",
      },
    ]);

    const view = await getAlertsView("prj_abcdefghijklmnopqrstuvwx", {
      f: ["market:pmkt_other_project", "severity:urgent"],
    });

    expect(view.facets).toEqual([{ axis: "severity", value: "urgent" }]);
    expect(mocks.prisma.triggeredAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.not.arrayContaining([{ keyword: expect.anything() }]),
        }),
      }),
    );
  });
});
