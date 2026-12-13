import { prisma } from "@/lib/db/prisma";
import * as budget from "@/lib/email/budget";
import { setInstanceMailRuntime } from "@/lib/email/instance-mail-runtime";
import * as providerFeedback from "@/lib/email/provider-feedback-store";
import { smtpEmailProvider } from "@/lib/email/providers/smtp";
import * as providerCrypto from "@/lib/providers/crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TriggeredAlertDeliveryPayload } from "./alert-delivery-payload";
import { deliverAlertEmailActivity } from "./alert-email-activity";
import { deliverAlertDigestEmailActivity } from "./digest-email";
import type { AlertDigestJob } from "./digest-types";
import { prismaPreparedEmailStore } from "./prepared-email-store";
import * as sendGate from "./send-gate";
import { buildAlertDigestWebhookBody } from "./webhook-envelope";

function clearEnv() {
  vi.stubEnv("EMAIL_PROVIDER", "");
  vi.stubEnv("EMAIL_FROM", "");
  vi.stubEnv("EMAIL_ALERTS_FROM", "");
  vi.stubEnv("SMTP_URL", "");
  vi.stubEnv("EMAIL_NOTIFICATIONS_DISABLED", "");
}

const payload: TriggeredAlertDeliveryPayload = {
  action: "Inspect SERP snapshot.",
  afterPosition: 12,
  alertId: "al_abcdefghijklmnopqrstuvwx",
  beforePosition: 1,
  conditionType: "position_drop",
  firedAt: "2026-12-13T18:46:40.000Z",
  headline: "tickward dropped #1 -> #12",
  keyword: "tickward",
  keywordId: "kw_abcdefghijklmnopqrstuvwx",
  projectDomain: "tickward.com",
  projectId: "prj_abcdefghijklmnopqrstuvwx",
  ruleId: "alr_abcdefghijklmnopqrstuvwx",
  ruleName: "Position drop >= 3",
};

const digestJob: AlertDigestJob = {
  alertIds: ["alert_1", "alert_2"],
  alerts: [
    {
      action: "Inspect SERP snapshot.",
      afterPosition: 12,
      alertId: "al_abcdefghijklmnopqrstuvwa",
      beforePosition: 1,
      conditionType: "position_drop",
      firedAt: "2026-12-13T18:46:40.000Z",
      headline: "tickward dropped #1 -> #12",
      keyword: "tickward",
      keywordId: "kw_abcdefghijklmnopqrstuvwx",
      projectDomain: "tickward.com",
      projectId: "prj_abcdefghijklmnopqrstuvwx",
      ruleId: "alr_abcdefghijklmnopqrstuvwx",
      ruleName: "Position drop >= 3",
    },
    {
      action: "Inspect SERP snapshot.",
      afterPosition: 12,
      alertId: "al_abcdefghijklmnopqrstuvwb",
      beforePosition: 1,
      conditionType: "position_drop",
      firedAt: "2026-12-13T18:46:40.000Z",
      headline: "tickward dropped #1 -> #12",
      keyword: "tickward",
      keywordId: "kw_abcdefghijklmnopqrstuvwx",
      projectDomain: "tickward.com",
      projectId: "prj_abcdefghijklmnopqrstuvwx",
      ruleId: "alr_abcdefghijklmnopqrstuvwx",
      ruleName: "Position drop >= 3",
    },
  ],
  channels: ["email"],
  conditionType: "position_drop",
  createdAt: "2026-12-13T18:46:40.000Z",
  deliveryClaimToken: "claim_1",
  email: {
    html: "<p>Digest</p>",
    subject: "Digest subject",
    text: "Digest",
  },
  emailRecipientsConfigured: true,
  projectDomain: "tickward.com",
  projectId: "project_1",
  projectName: "Tickward",
  recipients: [{ email: "owner@example.com", userId: "user_1" }],
  ruleId: "rule_1",
  ruleName: "Position drop >= 3",
  slackConnection: null,
  slackText: "Digest",
  suppressedTodayCount: 0,
  webhookBody: buildAlertDigestWebhookBody(
    {
      alert_count: 2,
      alerts: [],
      condition_type: "position_drop",
      project_domain: "tickward.com",
      project_id: "prj_abcdefghijklmnopqrstuvwx",
      rule_id: "alr_abcdefghijklmnopqrstuvwx",
      rule_name: "Position drop >= 3",
      suppressed_today_count: 0,
    },
    "2026-12-13T18:46:40.000Z",
  ),
  webhookEndpointIds: [],
};

describe("alert email runtime refresh and local HTTP delivery", () => {
  const preparedRows = new Map<string, Record<string, unknown>>();
  let budgetCount = 0;

  beforeEach(() => {
    clearEnv();
    setInstanceMailRuntime(null);
    preparedRows.clear();
    budgetCount = 0;

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEPLOYMENT_ENV", "development");
    vi.stubEnv("DEPLOYMENT_MODE", "self-host");
    vi.stubEnv("SITE_URL", "http://localhost:3000");

    vi.spyOn(prisma.deliveryAttempt, "create").mockResolvedValue({} as never);
    vi.spyOn(prisma.alertDigestSend, "findFirst").mockResolvedValue(null);
    vi.spyOn(prisma.triggeredAlert, "findMany").mockResolvedValue([
      { digestSubmissionStarted: false, id: "alert_1" },
      { digestSubmissionStarted: false, id: "alert_2" },
    ] as never);
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue({ uiLocale: "pl" } as never);
    vi.spyOn(sendGate, "resolveAlertEmailIds").mockResolvedValue({
      projectId: "project_1",
      ruleId: "rule_1",
      userId: "user_1",
    });
    vi.spyOn(sendGate, "alertEmailSendGate").mockResolvedValue({
      allowed: true,
      email: "owner@example.com",
      projectId: "project_1",
      userId: "user_1",
    });
    vi.spyOn(sendGate, "requireAlertEmailSend").mockResolvedValue({
      allowed: true,
      email: "owner@example.com",
      projectId: "project_1",
      userId: "user_1",
    });
    vi.spyOn(providerFeedback, "assertMailNotSuppressed").mockResolvedValue(undefined);
    vi.spyOn(providerFeedback, "recordMailReceipt").mockResolvedValue(undefined);
    vi.spyOn(budget, "reserveEmailDailyBudget").mockImplementation(async (category) => {
      budgetCount += 1;
      return {
        day: new Date("2026-12-13T00:00:00.000Z"),
        granted: true,
        limit: category === "bulk" ? 1_000 : 1_000,
        notificationDue: false,
      };
    });

    vi.spyOn(prismaPreparedEmailStore, "find").mockImplementation(async (identity) => {
      return (preparedRows.get(identity) as never) ?? null;
    });
    vi.spyOn(prismaPreparedEmailStore, "insert").mockImplementation(async (record) => {
      preparedRows.set(record.deliveryIdentity, { ...record });
      return record;
    });
    vi.spyOn(prismaPreparedEmailStore, "claimBudget").mockImplementation(async (identity) => {
      const row = preparedRows.get(identity);
      if (!row || row.budgetReserved) return false;
      row.budgetReserved = true;
      return true;
    });
    vi.spyOn(prismaPreparedEmailStore, "compareAndSet").mockImplementation(
      async (identity, state, update) => {
        const row = preparedRows.get(identity);
        if (!row || row.state !== state) return false;
        Object.assign(row, update);
        return true;
      },
    );
  });

  afterEach(() => {
    setInstanceMailRuntime(null);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("refreshes stored SMTP settings across immediate and digest alert sends and omits loopback unsubscribe headers", async () => {
    let activeSender = "Alerts One <alerts1@bisibility.local>";
    vi.spyOn(prisma.instanceMailConfig, "findUnique").mockImplementation((async () => ({
      credentialsCipher: JSON.stringify({
        smtpHost: "127.0.0.1",
        smtpPassword: "local",
        smtpPort: 2525,
        smtpUsername: "local",
      }),
      id: "default",
      provider: "smtp",
      sender: activeSender,
      updatedAt: new Date(),
    })) as never);
    vi.spyOn(providerCrypto, "decryptSecret").mockImplementation((cipher) => cipher);

    const sentPayloads: Array<{ from: string; headers?: Record<string, string>; text: string }> =
      [];
    vi.spyOn(smtpEmailProvider, "send").mockImplementation(async (msg) => {
      sentPayloads.push({ from: msg.from, headers: msg.headers, text: msg.text });
      return undefined;
    });

    const first = await deliverAlertEmailActivity({
      alertId: "alert_1",
      payload,
      recipientEmail: "owner@example.com",
    });
    expect(first).toMatchObject({ delivered: true, skipped: false });
    expect(sentPayloads[0]?.from).toBe("Alerts One <alerts1@bisibility.local>");
    expect(sentPayloads[0]?.headers).toBeUndefined();
    expect(sentPayloads[0]?.text).toContain(
      "http://localhost:3000/email/unsubscribe/notifications",
    );
    expect(budgetCount).toBe(1);

    const prepared = [...preparedRows.values()][0];
    expect(prepared).toMatchObject({
      headers: {},
      idempotent: false,
      providerId: "smtp",
      state: "accepted",
    });

    activeSender = "Alerts Two <alerts2@bisibility.local>";
    const digest = await deliverAlertDigestEmailActivity({
      job: digestJob,
      recipient: { email: "owner@example.com", userId: "user_1" },
    });
    expect(digest).toMatchObject({ delivered: true, skipped: false });
    expect(sentPayloads[1]?.from).toBe("Alerts Two <alerts2@bisibility.local>");
    expect(sentPayloads[1]?.headers).toBeUndefined();
    expect(budgetCount).toBe(2);
  });

  it("replays a prepared local HTTP message safely without regenerating tokens or double-reserving budget", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "smtp");
    vi.stubEnv("EMAIL_FROM", "Local Env <env@bisibility.local>");
    vi.stubEnv("SMTP_URL", "smtp://127.0.0.1:2525");
    vi.spyOn(prisma.instanceMailConfig, "findUnique").mockResolvedValue(null);

    const sent: Array<{ headers?: Record<string, string>; text: string }> = [];
    vi.spyOn(smtpEmailProvider, "send")
      .mockRejectedValueOnce(new Error("transient socket glitch"))
      .mockImplementationOnce(async (msg) => {
        sent.push({ headers: msg.headers, text: msg.text });
        return undefined;
      });

    await expect(
      deliverAlertEmailActivity({
        alertId: "alert_retry",
        payload,
        recipientEmail: "owner@example.com",
      }),
    ).rejects.toThrow();

    expect(budgetCount).toBe(1);
    const savedBeforeRetry = [...preparedRows.values()][0];
    expect(savedBeforeRetry?.state).toBe("prepared");
    // Simulate a legacy prepared row holding stale HTTP List-Unsubscribe headers.
    savedBeforeRetry.headers = {
      "List-Unsubscribe": "<http://localhost:3000/old>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    };

    const retried = await deliverAlertEmailActivity({
      alertId: "alert_retry",
      payload,
      recipientEmail: "owner@example.com",
    });
    expect(retried).toMatchObject({ delivered: true, skipped: false });
    expect(budgetCount).toBe(1);
    expect(sent[0]?.headers).toBeUndefined();
    expect(sent[0]?.text).toContain("http://localhost:3000/email/unsubscribe/notifications");
  });
});
