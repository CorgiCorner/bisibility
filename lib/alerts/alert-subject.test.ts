import { describe, expect, it } from "vitest";
import { aiSearchAlertPreviewFixture } from "./ai-search-alert.test-fixture";
import { aiSearchAlertSummary } from "./ai-search-evidence";
import { AI_SEARCH_RULE_DEFAULTS } from "./ai-search-rule-params";
import { alertSubjectColumns, alertSubjectIdentityWhere, readAlertSubject } from "./alert-subject";
import { readKeyedAlertEvent, readSerializedKeyedAlertEvent } from "./keyed-alert-event";

const subject = {
  key: "sc-domain:example.com",
  kind: "search_property",
  occurrence: "2026-10-28",
  scope: "web",
} as const;
const evidence = aiSearchAlertPreviewFixture(
  {
    current: { end: "2026-10-28", start: "2026-10-22" },
    previous: { end: "2026-10-21", start: "2026-10-15" },
  },
  [{ earlier: 200, later: 0, page: "https://example.com/guide" }],
  AI_SEARCH_RULE_DEFAULTS,
);
const columns = alertSubjectColumns(subject);
const { pages: preview, ...summary } = evidence;

describe("alert subject reader boundary", () => {
  it("round-trips both kinds through their columns and identity", () => {
    expect(columns).toEqual({
      keywordId: null,
      occurrenceKey: "2026-10-28",
      rankCheckId: null,
      subjectKey: "sc-domain:example.com",
      subjectKind: "search_property",
      subjectScope: "web",
    });
    expect(readAlertSubject(columns)).toEqual(subject);
    expect(alertSubjectIdentityWhere("rule_1", subject)).toEqual({
      occurrenceKey: "2026-10-28",
      ruleId: "rule_1",
      subjectKey: "sc-domain:example.com",
      subjectKind: "search_property",
      subjectScope: "web",
    });
    const keyword = { keywordId: "keyword_1", kind: "keyword", rankCheckId: "check_1" } as const;
    expect(readAlertSubject(alertSubjectColumns(keyword))).toEqual(keyword);
    expect(alertSubjectIdentityWhere("rule_1", keyword)).toEqual({
      keywordId: "keyword_1",
      rankCheckId: "check_1",
      ruleId: "rule_1",
    });
  });

  it.each([
    ["an unknown kind", { ...columns, subjectKind: "social_profile" }],
    ["an unknown kind that carries a keyword", { ...columns, keywordId: "kw", subjectKind: "x" }],
    ["a property without scope", { ...columns, subjectScope: null }],
    ["a keyword kind without a keyword", { ...columns, subjectKind: "keyword" }],
  ])("refuses %s", (_name, row) => {
    expect(readAlertSubject(row)).toBeNull();
  });

  it("reads known evidence and fails closed on an unknown condition, version or scope", () => {
    expect(readKeyedAlertEvent(subject, summary, preview)).toEqual({
      conditionType: "ai_search_metric_change",
      evidence,
      subject,
    });
    expect(readKeyedAlertEvent(subject, { ...summary, version: 99 }, preview)).toBeNull();
    expect(
      readKeyedAlertEvent(subject, { ...summary, condition: "audit_failed" }, preview),
    ).toBeNull();
    expect(readKeyedAlertEvent({ ...subject, scope: "news" }, summary, preview)).toBeNull();
    expect(readKeyedAlertEvent(null, summary, preview)).toBeNull();
    // A kind written by a newer release must not reuse a known renderer.
    const later = { ...subject, kind: "social_profile" } as unknown as typeof subject;
    expect(readKeyedAlertEvent(later, summary, preview)).toBeNull();
  });

  it.each([
    { metric: "position" },
    { direction: "sideways" },
    { windowDays: 14 },
    { thresholdPct: 0 },
    { thresholdPct: 101 },
    { matchingItemCount: 0 },
    { matchingItemCount: 1.5 },
    { storedItemCount: 5001 },
    { matchingItemCount: 5001, storedItemCount: 5000, capHit: false },
    { matchingItemCount: 2, storedItemCount: 1, capHit: true },
    { version: 1 },
    { version: 2 },
    { pages: preview },
  ])("rejects malformed or legacy stored evidence with %j", (overrides) => {
    expect(readKeyedAlertEvent(subject, { ...summary, ...overrides }, preview)).toBeNull();
  });

  it.each([{ earlier: 0 }, { later: -1 }, { later: 0.1 }])(
    "rejects malformed projected item metrics with %j",
    (overrides) => {
      expect(readKeyedAlertEvent(subject, summary, [{ ...preview[0], ...overrides }])).toBeNull();
    },
  );

  it("rejects missing and oversized previews", () => {
    expect(readKeyedAlertEvent(subject, summary, [])).toBeNull();
    const stored = aiSearchAlertSummary(evidence, AI_SEARCH_RULE_DEFAULTS, 5005);
    const pages = Array.from({ length: 9 }, (_, i) => ({
      ...preview[0],
      page: `https://example.com/${i}`,
    }));
    expect(readKeyedAlertEvent(subject, stored, pages)).toBeNull();
    expect(readKeyedAlertEvent(subject, stored, pages.slice(0, 8))).not.toBeNull();
  });

  it("keeps a maximal 5000-item summary under 1 KB", () => {
    const stored = aiSearchAlertSummary(
      {
        current: { start: "9999-12-04", end: "9999-12-31" },
        previous: { start: "9999-11-06", end: "9999-12-03" },
      },
      {
        metric: "impressions",
        direction: "rise",
        minVolume: 1_000_000,
        windowDays: 28,
        changePct: 1000,
      },
      5000,
    );
    expect(Buffer.byteLength(JSON.stringify(stored), "utf8")).toBeLessThan(1024);
    expect(stored).toMatchObject({ storedItemCount: 5000, matchingItemCount: 5000, capHit: false });
    expect(stored).not.toHaveProperty("pages");
  });

  it("never reads a serialized bell item of an unknown kind", () => {
    expect(readSerializedKeyedAlertEvent({ evidence, subject })).not.toBeNull();
    expect(
      readSerializedKeyedAlertEvent({ evidence, subject: { ...subject, kind: "social_profile" } }),
    ).toBeNull();
    expect(readSerializedKeyedAlertEvent({ evidence })).toBeNull();
  });
});
