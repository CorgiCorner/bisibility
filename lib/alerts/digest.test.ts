import { encryptSecret } from "@/lib/providers/crypto";
import { dateOnlyFromFrozenNow } from "@/tests/clock";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as delivery from "./delivery";
import { flushAlertDigests, type PendingAlertDigestRecord } from "./digest";

const mocks = vi.hoisted(() => ({
  enqueueAlertDigestJob: vi.fn(),
  notifyTriggeredAlertDelivered: vi.fn(),
  recordSuppressed: vi.fn(),
  reserveDeliveryBudgetOnce: vi.fn(),
  sendEmail: vi.fn(),
  prisma: {
    alertDigestSend: { deleteMany: vi.fn() },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    alertRuleDailyStat: { findUnique: vi.fn() },
    deliveryAttempt: { create: vi.fn() },
    membership: { findMany: vi.fn() },
    project: { findUnique: vi.fn() },
    notificationPreference: { findMany: vi.fn() },
    slackConnection: { findUnique: vi.fn() },
    triggeredAlert: { findMany: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/email/send", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/notifications/events", () => ({
  notifyTriggeredAlertDelivered: mocks.notifyTriggeredAlertDelivered,
}));
vi.mock("@/lib/temporal/alert-delivery-client", () => ({
  enqueueAlertDigestJob: mocks.enqueueAlertDigestJob,
}));
vi.mock("./daily-cap", () => ({
  recordSuppressed: mocks.recordSuppressed,
  reserveDeliveryBudgetOnce: mocks.reserveDeliveryBudgetOnce,
  utcDay: (now: Date) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())),
}));

const publicId = (prefix: string) => `${prefix}_a${"0".repeat(23)}`;

function pendingAlerts(
  count: number,
  options: {
    channels?: ("email" | "slack" | "webhook")[];
    endpoints?: number;
    ruleId?: string;
  } = {},
) {
  const ruleId = options.ruleId ?? "rule_1";
  return Array.from({ length: count }, (_, index) => ({
    afterPosition: index + 11,
    beforePosition: index + 1,
    createdAt: new Date("2026-07-21T10:00:00.000Z"),
    deliveredAt: null,
    deliveryState: "digest_pending",
    firedAt: new Date(new Date("2026-07-21T10:00:00.000Z").getTime() + index * 1_000),
    id: `alert_${index + 1}`,
    publicId: publicId("al"),
    keyword: { publicId: publicId("kw"), text: `keyword-${index + 1}` },
    keywordId: `keyword_${index + 1}`,
    payload: { action: "Review it", headline: `Alert ${index + 1}` },
    rankCheckId: `check_${index + 1}`,
    resolvedAt: null,
    rule: {
      channels: options.channels ?? ["email"],
      conditionType: "position_drop",
      createdBy: { email: "owner@example.com", id: "user_1" },
      id: ruleId,
      name: "Ranking drops",
      publicId: publicId("alr"),
      recipients: [{ user: { email: "second@example.com", id: "user_2" } }],
      project: {
        domain: "example.com",
        id: "project_1",
        name: "Example",
        publicId: publicId("prj"),
        slackConnection: { enabled: true, id: "slack_1" },
        webhookEndpoints: Array.from({ length: options.endpoints ?? 0 }, (_, endpointIndex) => ({
          hmacSecret: encryptSecret(`secret-${endpointIndex}`),
          id: `webhook_${endpointIndex + 1}`,
          url: `https://93.184.216.${34 + endpointIndex}/hook`,
        })),
      },
    },
    ruleId,
    snoozedUntil: null,
    status: "firing",
    subjectKind: "keyword",
    updatedAt: new Date("2026-07-21T10:00:00.000Z"),
  })) as unknown as PendingAlertDigestRecord[];
}

describe("alert digest flush", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$queryRaw.mockReset().mockResolvedValue([]);
    mocks.prisma.$transaction.mockImplementation((callback) =>
      callback({
        ...mocks.prisma,
        triggeredAlert: { ...mocks.prisma.triggeredAlert, findMany: async () => [] },
      }),
    );
    vi.unstubAllGlobals();
    vi.stubEnv("EMAIL_FROM", "bisibility <alerts@example.com>");
    mocks.reserveDeliveryBudgetOnce.mockResolvedValue({ granted: true, reused: false });
    mocks.recordSuppressed.mockResolvedValue({ overflowNoticeDue: false });
    mocks.prisma.alertRuleDailyStat.findUnique.mockResolvedValue({ suppressedCount: 0 });
    mocks.prisma.deliveryAttempt.create.mockResolvedValue({});
    // Every recipient in these fixtures is a current project member.
    mocks.prisma.membership.findMany.mockImplementation((input) =>
      Promise.resolve(((input?.where?.userId?.in ?? []) as string[]).map((userId) => ({ userId }))),
    );
    mocks.prisma.notificationPreference.findMany.mockResolvedValue([]);
    mocks.prisma.triggeredAlert.updateMany.mockImplementation((input) =>
      Promise.resolve({ count: input?.where?.id?.in?.length ?? 0 }),
    );
    mocks.sendEmail.mockResolvedValue(undefined);
    mocks.notifyTriggeredAlertDelivered.mockResolvedValue(undefined);
    mocks.enqueueAlertDigestJob.mockResolvedValue(undefined);
  });

  it("reuses the budget reservation a released digest alert already holds", async () => {
    const alerts = pendingAlerts(3);
    Object.assign(alerts[1] as object, {
      deliveryBudgetReservedAt: new Date("2026-07-21T10:30:00.000Z"),
    });
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue(alerts);
    await flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"));
    expect(mocks.reserveDeliveryBudgetOnce).toHaveBeenCalledOnce();
    expect(mocks.reserveDeliveryBudgetOnce).toHaveBeenCalledWith(
      expect.objectContaining({ alertId: "alert_2" }),
    );
  });

  it("sends separate webhook digests even if one batch contains both subject kinds", async () => {
    const longUrl = "https://example.com/".padEnd(4000, "x");
    const [keyword, page] = pendingAlerts(2, { channels: ["webhook"], endpoints: 1 });
    Object.assign(page, {
      keyword: null,
      keywordId: null,
      rankCheckId: null,
      subjectKind: "search_property",
      subjectKey: "sc-domain:example.com",
      subjectScope: "web",
      occurrenceKey: "2026-07-18",
      payload: {
        condition: "ai_search_metric_change",
        direction: "drop",
        metric: "clicks",
        thresholdPct: 25,
        windowDays: 7,
        matchingItemCount: 1,
        storedItemCount: 1,
        capHit: false,
        version: 3,
        current: { start: "2026-07-12", end: "2026-07-18" },
        previous: { start: "2026-07-05", end: dateOnlyFromFrozenNow({ days: 1 }) },
      },
    });
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([keyword, page]);
    mocks.prisma.$queryRaw.mockResolvedValueOnce([
      { alertId: page.id, earlier: 200, later: 0, page: longUrl },
    ]);
    const result = await flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"));
    expect(result).toMatchObject({ alertsQueued: 2, digestsQueued: 2 });
    const jobs = mocks.enqueueAlertDigestJob.mock.calls.map(([job]) => job);
    expect(JSON.stringify(jobs[1])).not.toContain(longUrl);
    expect(jobs[1].alerts[0].evidence.pages[0].page).toBe(`${longUrl.slice(0, 499)}…`);
    const bodies = jobs.map((job) => job.webhookBody);
    expect(bodies).toMatchObject([
      {
        event: "alert.digest",
        schemaVersion: 3,
        data: { alert_count: 1, alerts: [{ keyword: "keyword-1" }] },
      },
      {
        event: "alert.subject.digest",
        schemaVersion: 1,
        data: { alert_count: 1, alerts: [{ subject: { kind: "search_property" } }] },
      },
    ]);
  });

  it("coalesces pending alerts into one email per rule", async () => {
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue(pendingAlerts(3));

    await expect(flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"))).resolves.toEqual({
      alertsQueued: 3,
      alertsSuppressed: 0,
      digestsQueued: 1,
      groupsFailed: 0,
    });

    expect(mocks.enqueueAlertDigestJob).toHaveBeenCalledOnce();
    expect(mocks.enqueueAlertDigestJob).toHaveBeenCalledWith(
      expect.objectContaining({
        email: expect.objectContaining({
          subject: expect.stringContaining("3 alerts"),
          text: expect.stringMatching(/keyword-1[\s\S]*keyword-2[\s\S]*keyword-3/),
        }),
        recipients: [{ email: "second@example.com", userId: "user_2" }],
      }),
    );
    expect(mocks.prisma.notificationPreference.findMany).toHaveBeenCalledOnce();
    const job = mocks.enqueueAlertDigestJob.mock.calls[0]?.[0];
    expect(mocks.reserveDeliveryBudgetOnce).toHaveBeenCalledWith(
      expect.objectContaining({ deliveryClaimToken: job.deliveryClaimToken }),
    );
    expect(mocks.prisma.triggeredAlert.updateMany).toHaveBeenCalledWith({
      data: {
        deliveryClaimedAt: expect.any(Date),
        deliveryClaimToken: expect.any(String),
        deliveryState: "digesting",
        digestSubmissionStarted: false,
      },
      where: {
        deliveryState: "digest_pending",
        id: { in: ["alert_1", "alert_2", "alert_3"] },
        OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: expect.any(Date) } }],
        status: { not: "resolved" },
      },
    });
  });

  it.each([true, false])(
    "preserves configured=%s when the digest has no eligible recipients",
    async (configured) => {
      const alerts = pendingAlerts(3);
      if (!configured) {
        for (const alert of alerts) {
          alert.rule.recipients = [];
          alert.rule.createdBy = null;
        }
      }
      mocks.prisma.notificationPreference.findMany.mockResolvedValue([
        { alertEmail: false, userId: "user_2" },
      ]);
      mocks.prisma.triggeredAlert.findMany.mockResolvedValue(alerts);

      await flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"));

      expect(mocks.enqueueAlertDigestJob).toHaveBeenCalledWith(
        expect.objectContaining({
          emailRecipientsConfigured: configured,
          recipients: [],
        }),
      );
    },
  );

  it("flush skips muted and resolved alerts", async () => {
    const now = new Date("2026-07-21T11:00:00.000Z");
    const alerts = pendingAlerts(3);
    alerts[0].snoozedUntil = new Date("2026-07-21T12:00:00.000Z");
    alerts[1].status = "resolved";
    mocks.prisma.triggeredAlert.findMany.mockImplementation((input) => {
      const lifecycleAware = JSON.stringify(input.where).includes("snoozedUntil");
      return Promise.resolve(lifecycleAware ? [alerts[2]] : alerts);
    });

    await flushAlertDigests(now);

    expect(mocks.enqueueAlertDigestJob).toHaveBeenCalledWith(
      expect.objectContaining({ alertIds: ["alert_3"] }),
    );
    expect(mocks.prisma.triggeredAlert.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { deliveryState: "skipped" } }),
    );
    expect(mocks.prisma.deliveryAttempt.create).not.toHaveBeenCalled();
  });

  it("skips events this release cannot render and still sends the known ones", async () => {
    const [keywordAlert, unknownKind, unknownEvidence] = pendingAlerts(3);
    // Rows a newer release could write: a kind without a reader, and known identity
    // with an evidence version this release does not know.
    Object.assign(unknownKind as object, {
      keyword: null,
      keywordId: null,
      occurrenceKey: "run_1",
      rankCheckId: null,
      subjectKey: "profile",
      subjectKind: "social_profile",
      subjectScope: "all",
    });
    Object.assign(unknownEvidence as object, {
      keyword: null,
      keywordId: null,
      occurrenceKey: "2026-07-20",
      payload: { condition: "ai_search_metric_change", version: 99 },
      rankCheckId: null,
      subjectKey: "sc-domain:example.com",
      subjectKind: "search_property",
      subjectScope: "web",
    });
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([
      keywordAlert,
      unknownKind,
      unknownEvidence,
    ]);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"));
      expect(logged).toHaveBeenCalledTimes(2);
    } finally {
      logged.mockRestore();
    }

    expect(mocks.prisma.triggeredAlert.updateMany).toHaveBeenCalledWith({
      data: { deliveryState: "skipped" },
      where: { deliveryState: "digest_pending", id: { in: ["alert_2", "alert_3"] } },
    });
    expect(mocks.enqueueAlertDigestJob).toHaveBeenCalledOnce();
    const job = mocks.enqueueAlertDigestJob.mock.calls[0]?.[0];
    expect(job.alertIds).toEqual(["alert_1"]);
    expect(job.alerts).toEqual([expect.objectContaining({ keyword: "keyword-1" })]);
    expect(job.email.text).not.toContain("profile");
  });

  it("renders a property event from its stored condition after the rule changed", async () => {
    const [propertyAlert] = pendingAlerts(1);
    Object.assign(propertyAlert as object, {
      keyword: null,
      keywordId: null,
      occurrenceKey: "2026-07-20",
      payload: {
        condition: "ai_search_metric_change",
        direction: "drop",
        metric: "clicks",
        thresholdPct: 25,
        windowDays: 7,
        current: { end: "2026-07-20", start: "2026-07-14" },
        previous: { end: "2026-07-13", start: "2026-07-07" },
        matchingItemCount: 1,
        storedItemCount: 1,
        capHit: false,
        version: 3,
      },
      rankCheckId: null,
      subjectKey: "sc-domain:example.com",
      subjectKind: "search_property",
      subjectScope: "web",
    });
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([propertyAlert]);
    mocks.prisma.$queryRaw.mockResolvedValueOnce([
      { alertId: propertyAlert.id, earlier: 200, later: 0, page: "https://example.com/guide" },
    ]);

    await flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"));

    const job = mocks.enqueueAlertDigestJob.mock.calls[0]?.[0];
    expect(job.alerts).toEqual([
      expect.objectContaining({
        conditionType: "ai_search_metric_change",
        matchingItemCount: 1,
        subject: {
          key: "sc-domain:example.com",
          kind: "search_property",
          occurrence: "2026-07-20",
          scope: "web",
        },
      }),
    ]);
    expect(job.email.text).toContain("https://example.com/guide · Clicks: 200 → 0");
  });

  it("queues one digest with every webhook endpoint id", async () => {
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue(
      pendingAlerts(5, { channels: ["webhook"], endpoints: 2 }),
    );

    await flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"));

    expect(mocks.enqueueAlertDigestJob).toHaveBeenCalledWith(
      expect.objectContaining({
        webhookBody: expect.objectContaining({
          data: expect.objectContaining({ alerts: expect.arrayContaining([]) }),
          event: "alert.digest",
        }),
        webhookEndpointIds: ["webhook_1", "webhook_2"],
      }),
    );
    const job = mocks.enqueueAlertDigestJob.mock.calls[0]?.[0];
    expect(job.webhookBody.data.alerts).toHaveLength(5);
  });

  it("digest carries all pending alerts and suppresses nothing while budget remains", async () => {
    mocks.prisma.slackConnection.findUnique.mockResolvedValue({
      accessTokenHash: encryptSecret("xoxb-test"),
      channelId: "C123",
      enabled: true,
    });
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue(
      pendingAlerts(25, { channels: ["email", "slack"] }),
    );

    await expect(flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"))).resolves.toEqual({
      alertsQueued: 25,
      alertsSuppressed: 0,
      digestsQueued: 1,
      groupsFailed: 0,
    });

    expect(mocks.enqueueAlertDigestJob).toHaveBeenCalledOnce();
    const job = mocks.enqueueAlertDigestJob.mock.calls[0]?.[0];
    const emailText = job.email.text as string;
    const slackText = job.slackText as string;
    expect(emailText.match(/^keyword-/gm) ?? []).toHaveLength(20);
    expect(slackText.match(/^keyword-/gm) ?? []).toHaveLength(20);
    expect(emailText).toContain("+5 more");
    expect(slackText).toContain("+5 more");
    expect(emailText).not.toContain("daily cap");
    expect(job.alertIds).toHaveLength(25);
    expect(mocks.reserveDeliveryBudgetOnce).toHaveBeenCalledOnce();
    expect(mocks.recordSuppressed).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("overflow beyond the job bound is deferred, not suppressed", async () => {
    const alerts = pendingAlerts(250);
    mocks.prisma.triggeredAlert.findMany.mockImplementation(() =>
      Promise.resolve(alerts.filter((alert) => alert.deliveryState === "digest_pending")),
    );
    mocks.prisma.triggeredAlert.updateMany.mockImplementation((input) => {
      const ids = input?.where?.id?.in as string[] | undefined;
      if (!ids) return Promise.resolve({ count: 0 });
      for (const alert of alerts) {
        if (ids.includes(alert.id)) alert.deliveryState = input.data.deliveryState;
      }
      return Promise.resolve({ count: ids.length });
    });

    await expect(flushAlertDigests(new Date("2026-07-21T11:00:00.000Z"))).resolves.toEqual({
      alertsQueued: 200,
      alertsSuppressed: 0,
      digestsQueued: 1,
      groupsFailed: 0,
    });

    const job = mocks.enqueueAlertDigestJob.mock.calls[0]?.[0];
    expect(job.alertIds).toHaveLength(200);
    expect(alerts.slice(200).every((alert) => alert.deliveryState === "digest_pending")).toBe(true);
    expect(mocks.recordSuppressed).not.toHaveBeenCalled();
  });

  it("restores digest-pending state when queue handoff fails", async () => {
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue(pendingAlerts(3));
    mocks.enqueueAlertDigestJob.mockRejectedValue(new Error("Temporal unavailable"));

    await expect(flushAlertDigests()).resolves.toMatchObject({ groupsFailed: 1 });

    expect(mocks.prisma.triggeredAlert.updateMany).toHaveBeenLastCalledWith({
      data: {
        deliveryClaimedAt: null,
        deliveryClaimToken: null,
        deliveryState: "digest_pending",
      },
      where: {
        deliveryClaimToken: expect.any(String),
        deliveryState: "digesting",
        digestSubmissionStarted: false,
        id: { in: ["alert_1", "alert_2", "alert_3"] },
      },
    });
  });

  it("suppresses over-cap groups without sending overflow email", async () => {
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue(pendingAlerts(3));
    mocks.reserveDeliveryBudgetOnce.mockResolvedValue({ granted: false, reused: false });
    mocks.recordSuppressed
      .mockResolvedValueOnce({ overflowNoticeDue: true })
      .mockResolvedValueOnce({ overflowNoticeDue: false });

    await expect(flushAlertDigests()).resolves.toMatchObject({ alertsSuppressed: 3 });
    await expect(flushAlertDigests()).resolves.toMatchObject({ alertsSuppressed: 3 });

    expect(mocks.prisma.triggeredAlert.updateMany).toHaveBeenCalledWith({
      data: {
        deliveryClaimedAt: null,
        deliveryClaimToken: null,
        deliveryState: "suppressed",
      },
      where: {
        deliveryClaimToken: expect.any(String),
        deliveryState: "digesting",
        id: { in: ["alert_1", "alert_2", "alert_3"] },
      },
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.prisma.deliveryAttempt.create).not.toHaveBeenCalled();
  });

  it("sends the version 3 cap notice for an app-only AI Search rule", async () => {
    const now = new Date("2026-07-21T11:00:00.000Z");
    const [alert] = pendingAlerts(1, { channels: ["webhook"], endpoints: 1 });
    Object.assign(alert, {
      keyword: null,
      keywordId: null,
      occurrenceKey: "2026-07-20",
      payload: {
        condition: "ai_search_metric_change",
        direction: "drop",
        metric: "clicks",
        thresholdPct: 25,
        windowDays: 7,
        current: { end: "2026-07-20", start: "2026-07-14" },
        previous: { end: "2026-07-13", start: "2026-07-07" },
        matchingItemCount: 1,
        storedItemCount: 1,
        capHit: false,
        version: 3,
      },
      rankCheckId: null,
      subjectKey: "sc-domain:example.com",
      subjectKind: "search_property",
      subjectScope: "web",
    });
    Object.assign(alert.rule, {
      conditionType: "ai_search_metric_change",
      name: "AI Search clicks drop",
    });
    alert.rule.project.webhookEndpoints[0].enabled = true;
    mocks.prisma.triggeredAlert.findMany.mockResolvedValue([alert]);
    mocks.prisma.$queryRaw.mockResolvedValueOnce([
      { alertId: alert.id, earlier: 200, later: 0, page: "https://example.com/guide" },
    ]);
    mocks.reserveDeliveryBudgetOnce.mockResolvedValue({ granted: false, reused: false });
    mocks.recordSuppressed.mockResolvedValue({ overflowNoticeDue: true });
    const post = vi
      .spyOn(delivery, "postSignedBody")
      .mockResolvedValue({ latencyMs: 0, status: 200 });
    vi.setSystemTime(now);
    try {
      await expect(flushAlertDigests(now)).resolves.toMatchObject({ alertsSuppressed: 1 });
      expect(post).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "webhook_1" }), {
        created_at: now.toISOString(),
        data: {
          project_id: publicId("prj"),
          rule_id: publicId("alr"),
          rule_name: "AI Search clicks drop",
          suppressed_count: 1,
        },
        event: "alert.daily_cap_reached",
        schemaVersion: 3,
      });
    } finally {
      vi.useRealTimers();
      post.mockRestore();
    }
  });
});
