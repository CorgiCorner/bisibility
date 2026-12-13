import { activeLocaleValues } from "@/i18n/config";
import { triggeredAlertNotificationInput } from "@/lib/notifications/alert-delivery";
import { describe, expect, it, vi } from "vitest";
import { aiSearchAlertPreviewFixture } from "./ai-search-alert.test-fixture";
import { AI_SEARCH_RULE_DEFAULTS } from "./ai-search-rule-params";
import type {
  KeywordAlertDeliveryPayload,
  TriggeredAlertDeliveryPayload,
} from "./alert-delivery-payload";
import { SEARCH_PROPERTY_ALERT_SUBJECT, type SearchPropertyAlertSubject } from "./alert-subject";
import { slackMessageText } from "./delivery";
import { renderAlertDigest } from "./digest-render";
import { keyedAlertDeliveryFields, renderAlertEmailBody } from "./keyed-alert-delivery";
import { readSerializedKeyedAlertEvent } from "./keyed-alert-event";
import { alertPushMessage, digestPushMessage } from "./push-content";
import { buildAlertDigestWebhookBody, buildAlertFiredWebhookBody } from "./webhook-envelope";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

const id = (prefix: string) => `${prefix}_a${"0".repeat(23)}`;
const firedAt = "2026-10-28T15:00:00.000Z";
const queuedKeyword: KeywordAlertDeliveryPayload = {
  action: "Review the rank check.",
  afterPosition: 14,
  alertId: id("al"),
  beforePosition: 8,
  conditionType: "exits_top_n",
  firedAt,
  headline: "Keyword exited the top 10",
  keyword: "example query",
  keywordId: id("kw"),
  projectDomain: "example.com",
  projectId: id("prj"),
  ruleId: id("alr"),
  ruleName: "Top 10",
};
const subject: SearchPropertyAlertSubject = {
  key: "sc-domain:example.com",
  kind: SEARCH_PROPERTY_ALERT_SUBJECT,
  occurrence: "2026-10-25",
  scope: "web",
};
const evidence = aiSearchAlertPreviewFixture(
  {
    current: { start: "2026-10-19", end: "2026-10-25" },
    previous: { start: "2026-10-12", end: "2026-10-18" },
  },
  [{ earlier: 200, later: 0, page: "https://example.com/guide" }],
  AI_SEARCH_RULE_DEFAULTS,
);

function keyedFields(stored: unknown) {
  const event = readSerializedKeyedAlertEvent({ subject, evidence: stored });
  if (!event) throw new Error("fixture evidence must be readable");
  return keyedAlertDeliveryFields(event);
}

const pageAlert = {
  alertId: id("al"),
  firedAt,
  projectDomain: "example.com",
  projectId: id("prj"),
  ruleId: id("alr"),
  ruleName: "AI Search clicks drop",
  ...keyedFields(evidence),
};

function digest(payload: TriggeredAlertDeliveryPayload) {
  return renderAlertDigest({
    alerts: [payload],
    conditionType: payload.conditionType,
    createdAt: new Date(firedAt),
    projectDomain: payload.projectDomain,
    projectId: payload.projectId,
    projectName: "Example",
    ruleId: payload.ruleId,
    ruleName: payload.ruleName,
    suppressedTodayCount: 0,
  });
}

function bell(payload: TriggeredAlertDeliveryPayload) {
  return triggeredAlertNotificationInput({
    payload,
    projectInternalId: "project_1",
    triggeredAlertId: "alert_1",
  });
}

describe("page-aware delivery", () => {
  const pageLine = "https://example.com/guide · Clicks: 200 → 0";
  const dates = "Oct 12 – 18, 2026 vs Oct 19 – 25, 2026";

  it("uses the stored total for previews, not the retained page list", async () => {
    const pages = Array.from({ length: 8 }, () => evidence.pages[0]);
    const payload = {
      ...pageAlert,
      ...keyedFields({ ...evidence, matchingItemCount: 123, storedItemCount: 123, pages }),
    };
    expect(payload.matchingItemCount).toBe(123);
    expect(renderAlertEmailBody(payload).text).toContain("115 more pages");
    expect(slackMessageText(payload)).toContain("115 more pages");
    expect(digest(payload).email.text).toContain("115 more pages");
    expect((await digestPushMessage({ ...payload, alerts: [payload, payload] })).body).toContain(
      "122 more pages",
    );
    expect(buildAlertFiredWebhookBody(payload, firedAt).data).toMatchObject({
      evidence: { matching_page_count: 123 },
    });
  });

  it("labels a batch with the event count and previewed surface and opens the feed", async () => {
    const push = await digestPushMessage({
      ...pageAlert,
      alerts: [pageAlert, { ...pageAlert, subject: { ...subject, scope: "discover" } }],
    });
    expect(push.title).toBe("2 AI Search alerts");
    expect(push.body).toContain("Web");
    expect(push.data).toEqual({
      href: `/app/${id("prj")}/alerts`,
      project_id: id("prj"),
      rule_id: id("alr"),
    });
  });

  it.each(activeLocaleValues)("localizes the digest for %s", async (locale) => {
    const push = await digestPushMessage({ ...pageAlert, alerts: [pageAlert, pageAlert], locale });
    expect(push.title).toContain(new Intl.NumberFormat(locale).format(2));
    expect(push.body).toContain(evidence.pages[0].page);
    expect(push.body).not.toContain("{surface}");
    if (locale !== "en") expect(push.title).not.toBe("2 AI Search alerts");
  });

  it("renders a relative CTR rise with localized percentages while keeping webhook ratios", async () => {
    const ctrEvidence = aiSearchAlertPreviewFixture(
      evidence,
      [{ ...evidence.pages[0], earlier: 0.1, later: 0.131 }],
      {
        metric: "ctr",
        direction: "rise",
        minVolume: 600,
        windowDays: 28,
        changePct: 30,
      },
    );
    const ctr = { ...pageAlert, ...keyedFields(ctrEvidence) };
    const push = await digestPushMessage({ ...ctr, alerts: [ctr], locale: "de" });
    expect(push.title).toBe("AI Search · Anstieg bei CTR");
    expect(push.body).toContain(
      `CTR: ${new Intl.NumberFormat("de", { style: "percent", maximumFractionDigits: 2 }).format(0.1)} → ${new Intl.NumberFormat("de", { style: "percent", maximumFractionDigits: 2 }).format(0.131)}`,
    );
    for (const body of [
      renderAlertEmailBody(ctr).text,
      slackMessageText(ctr),
      digest(ctr).email.text,
    ]) {
      expect(body).toContain("AI Search CTR rose");
      expect(body).toContain("CTR: 10% → 13.1%");
    }
    expect(buildAlertFiredWebhookBody(ctr, firedAt).data).toMatchObject({
      evidence: {
        metric: "ctr",
        direction: "rise",
        window_days: 28,
        threshold_pct: 30,
        pages: [{ earlier: 0.1, later: 0.131, page: evidence.pages[0].page }],
      },
    });
  });

  it("refuses a mixed subject list at the webhook boundary", () => {
    expect(() =>
      buildAlertDigestWebhookBody(
        {
          ...digest(queuedKeyword).webhookBody.data,
          alerts: [pageAlert, queuedKeyword],
        },
        firedAt,
      ),
    ).toThrow("must group keyword and non-keyword alerts separately");
  });

  it("bounds a 4,000 character preview without modifying the stored evidence", () => {
    const page = "https://example.com/".padEnd(4000, "a");
    const stored = { ...evidence, pages: [{ ...evidence.pages[0], page }] };
    const fields = keyedFields(stored);
    const payload = { ...pageAlert, ...fields };
    expect(stored.pages[0].page).toBe(page);
    expect(fields.evidence.pages[0].page).toBe(`${page.slice(0, 499)}…`);
    expect(JSON.stringify(digest(payload))).not.toContain(page);
    expect(renderAlertEmailBody(payload).text).toContain(`${page.slice(0, 499)}…`);
    expect(slackMessageText(payload)).toContain(`${page.slice(0, 499)}…`);
    expect(JSON.stringify(buildAlertFiredWebhookBody(payload, firedAt))).toContain(
      `${page.slice(0, 499)}…`,
    );
  });

  it("includes the affected page, clicks and comparison in email and Slack", () => {
    const email = renderAlertEmailBody(pageAlert);
    for (const body of [email.html, email.text, slackMessageText(pageAlert)]) {
      expect(body).toContain(pageLine);
      expect(body).toContain(dates);
    }
  });

  it("bounds URLs at render time even for a queued payload without bounded previews", async () => {
    const page = "https://example.com/".padEnd(4000, "x");
    const payload = {
      ...pageAlert,
      evidence: { ...evidence, pages: [{ ...evidence.pages[0], page }] },
    };
    const preview = `${page.slice(0, 499)}…`;
    const bodies = [
      renderAlertEmailBody(payload).text,
      slackMessageText(payload),
      JSON.stringify(buildAlertFiredWebhookBody(payload, firedAt)),
      (await digestPushMessage({ ...payload, alerts: [payload, payload] })).body,
    ];
    for (const body of bodies) {
      expect(body).toContain(preview);
      expect(body).not.toContain(page);
    }
  });

  it("renders a bounded push with the page, clicks and comparison", async () => {
    const push = alertPushMessage(
      { conditionType: pageAlert.conditionType, topN: null },
      pageAlert,
    );
    expect(push.body).toContain(pageLine);
    expect(push.body).toContain(dates);
    expect(push.data).not.toHaveProperty("keyword_id");
    expect(await digestPushMessage({ ...pageAlert, alerts: [pageAlert] })).toMatchObject({
      body: push.body,
    });
  });

  it("keeps long page URLs within the push payload budget without dropping the counts", () => {
    const longEvidence = {
      ...evidence,
      pages: [
        {
          ...evidence.pages[0],
          page: `https://example.com/${"界".repeat(2000)}`,
        },
      ],
    };
    const longAlert = { ...pageAlert, ...keyedFields(longEvidence) };
    const push = alertPushMessage(
      { conditionType: longAlert.conditionType, topN: null },
      longAlert,
    );
    expect(Buffer.byteLength(JSON.stringify(push))).toBeLessThan(4000);
    expect(push.body).toContain("Clicks: 200 → 0");
  });

  it("serializes the neutral subject and versioned evidence and preserves them in the digest", () => {
    const webhook = buildAlertFiredWebhookBody(pageAlert, firedAt);
    expect(webhook).toMatchObject({ event: "alert.subject.fired", schemaVersion: 1 });
    expect(webhook.data).toEqual({
      action: "Open Alerts to review the affected pages.",
      alert_id: id("al"),
      condition_type: "ai_search_metric_change",
      evidence: {
        condition: "ai_search_metric_change",
        current: evidence.current,
        matching_page_count: 1,
        direction: "drop",
        metric: "clicks",
        pages: [{ earlier: 200, later: 0, page: evidence.pages[0].page }],
        threshold_pct: 25,
        window_days: 7,
        previous: evidence.previous,
        version: 3,
      },
      fired_at: firedAt,
      headline: "AI Search clicks dropped",
      project_domain: "example.com",
      project_id: id("prj"),
      rule_id: id("alr"),
      rule_name: "AI Search clicks drop",
      subject: {
        key: "sc-domain:example.com",
        kind: "search_property",
        occurrence: "2026-10-25",
        scope: "web",
      },
    });
    const rendered = digest(pageAlert);
    expect(rendered.webhookBody).toMatchObject({ event: "alert.subject.digest", schemaVersion: 1 });
    expect(rendered.webhookBody.data.alerts).toEqual([webhook.data]);
    for (const body of [rendered.email.html, rendered.email.text, rendered.slackText]) {
      expect(body).toContain(pageLine);
      expect(body).toContain(dates);
    }
  });

  it("stores structured evidence in the bell without adding a keyword", () => {
    const item = bell(pageAlert);
    expect(item.payload).toMatchObject({ evidence, matchingItemCount: 1, subject });
    expect(item.payload).not.toHaveProperty("keywordId");
    expect(item).toMatchObject({
      idempotencyKey: "triggered-alert:alert_1:delivered",
      type: "alert_fired",
    });
  });
});

describe("pre-existing queued keyword delivery", () => {
  // A queued job has ordinary JSON and no subject discriminator.
  const alert = JSON.parse(JSON.stringify(queuedKeyword)) as KeywordAlertDeliveryPayload;
  const wire = {
    action: "Review the rank check.",
    after_position: 14,
    alert_id: id("al"),
    before_position: 8,
    condition_type: "exits_top_n",
    fired_at: firedAt,
    headline: "Keyword exited the top 10",
    keyword: "example query",
    keyword_id: id("kw"),
    project_domain: "example.com",
    project_id: id("prj"),
    rule_id: id("alr"),
    rule_name: "Top 10",
  };

  it("preserves email and Slack text and markup", () => {
    expect(renderAlertEmailBody(alert)).toEqual({
      html: "<p><strong>Keyword exited the top 10</strong></p><p>Review the rank check.</p>",
      text: "Keyword exited the top 10\n\nReview the rank check.",
    });
    expect(slackMessageText(alert)).toBe(
      "Keyword exited the top 10\nexample query on example.com: #8 to #14\nReview the rank check.",
    );
  });

  it("preserves signed webhook bytes and the digest representation", () => {
    const webhook = buildAlertFiredWebhookBody(alert, firedAt);
    expect(JSON.stringify(webhook)).toBe(
      JSON.stringify({
        created_at: firedAt,
        data: wire,
        event: "alert.fired",
        schemaVersion: 3,
      }),
    );
    const rendered = digest(alert);
    const digestText =
      "[bisibility] 1 alert - Top 10 - Example\nRule: Top 10\nCondition: exits_top_n\nProject: example.com\n\nexample query: #8 -> #14";
    expect(rendered.email.text).toBe(digestText);
    expect(rendered.slackText).toBe(digestText);
    // Signed JSON bytes captured before this change from the HEAD~ implementation.
    expect(JSON.stringify(webhook)).toBe(
      `{"created_at":"2026-10-28T15:00:00.000Z","data":{"action":"Review the rank check.","after_position":14,"alert_id":"al_a00000000000000000000000","before_position":8,"condition_type":"exits_top_n","fired_at":"2026-10-28T15:00:00.000Z","headline":"Keyword exited the top 10","keyword":"example query","keyword_id":"kw_a00000000000000000000000","project_domain":"example.com","project_id":"prj_a00000000000000000000000","rule_id":"alr_a00000000000000000000000","rule_name":"Top 10"},"event":"alert.fired","schemaVersion":3}`,
    );
    expect(JSON.stringify(rendered.webhookBody)).toBe(
      `{"created_at":"2026-10-28T15:00:00.000Z","data":{"alert_count":1,"alerts":[{"action":"Review the rank check.","after_position":14,"alert_id":"al_a00000000000000000000000","before_position":8,"condition_type":"exits_top_n","fired_at":"2026-10-28T15:00:00.000Z","headline":"Keyword exited the top 10","keyword":"example query","keyword_id":"kw_a00000000000000000000000","project_domain":"example.com","project_id":"prj_a00000000000000000000000","rule_id":"alr_a00000000000000000000000","rule_name":"Top 10"}],"condition_type":"exits_top_n","project_domain":"example.com","project_id":"prj_a00000000000000000000000","rule_id":"alr_a00000000000000000000000","rule_name":"Top 10","suppressed_today_count":0},"event":"alert.digest","schemaVersion":3}`,
    );
  });

  it("preserves legacy push and bell serialization", () => {
    expect(
      JSON.stringify(alertPushMessage({ conditionType: "exits_top_n", topN: 10 }, alert)),
    ).toBe(
      JSON.stringify({
        body: '"example query" is now #14 (was #8).',
        collapseId: `${id("alr")}:${id("kw")}`,
        data: {
          alert_id: id("al"),
          keyword_id: id("kw"),
          project_id: id("prj"),
          rule_id: id("alr"),
        },
        threadId: id("prj"),
        title: "Keyword fell out of the top 10",
      }),
    );
    expect(JSON.stringify(bell(alert).payload)).toBe(
      JSON.stringify({
        afterPosition: 14,
        alertId: id("al"),
        beforePosition: 8,
        conditionType: "exits_top_n",
        test: false,
        firedAt,
        keyword: "example query",
        keywordId: id("kw"),
        meta: "example query on example.com",
        ruleId: id("alr"),
        ruleName: "Top 10",
      }),
    );
  });
});
