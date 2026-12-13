import { renderWithAlertMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { aiSearchAlertPreviewFixture } from "@/lib/alerts/ai-search-alert.test-fixture";
import { AI_SEARCH_RULE_DEFAULTS } from "@/lib/alerts/ai-search-rule-params";
import type { TriggeredAlertFeedView } from "@/lib/alerts/alert-data";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AiSearchAlertPages } from "./AiSearchAlertPages";
import { UnreadSummary } from "./AlertFeedSections";

const alerts: TriggeredAlertFeedView[] = [
  {
    afterPosition: 12,
    beforePosition: 4,
    condition: {
      changePct: null,
      competitorDomain: null,
      dropPositions: 8,
      serpFeature: null,
      thresholdPosition: null,
      topN: null,
    },
    conditionType: "position_drop",
    deliveryAttempts: [],
    deliveryState: "delivered",
    firedAt: new Date().toISOString(),
    id: "al_abcdefghijklmnopqrstuvwx",
    keyword: "rank tracker",
    device: "desktop",
    rule: "Slipped",
    severity: "urgent",
    unread: true,
  },
  {
    afterPosition: 5,
    beforePosition: 7,
    condition: {
      changePct: null,
      competitorDomain: null,
      dropPositions: 2,
      serpFeature: null,
      thresholdPosition: null,
      topN: null,
    },
    conditionType: "position_drop",
    deliveryAttempts: [],
    deliveryState: "delivered",
    firedAt: new Date().toISOString(),
    id: "al_bcdefghijklmnopqrstuvwxy",
    keyword: "keyword research",
    device: "mobile",
    rule: "Improved",
    severity: "warning",
    unread: true,
  },
  {
    afterPosition: 3,
    beforePosition: 5,
    condition: {
      changePct: null,
      competitorDomain: null,
      dropPositions: 2,
      serpFeature: null,
      thresholdPosition: null,
      topN: null,
    },
    conditionType: "position_drop",
    deliveryAttempts: [],
    deliveryState: "delivered",
    firedAt: new Date().toISOString(),
    id: "al_cdefghijklmnopqrstuvwxyz",
    keyword: "rank monitoring",
    device: "desktop",
    rule: "Updated",
    severity: "info",
    unread: true,
  },
];

describe("UnreadSummary", () => {
  it("uses simple color dots for severity legend entries", () => {
    render(<UnreadSummary alerts={alerts} readIds={new Set()} />);

    const summary = screen.getByText("Unacknowledged alerts").parentElement;
    expect(summary).not.toBeNull();
    expect(summary?.querySelectorAll("svg")).toHaveLength(0);

    for (const label of ["Urgent", "Warning", "Info"]) {
      const legendEntry = screen.getByText(label).parentElement;
      const dot = legendEntry?.firstElementChild;

      expect(dot).toHaveClass("h-[7px]", "w-[7px]", "rounded-full");
      expect(dot).not.toHaveClass("rounded-control");
    }
  });
});

it("renders an eight-page history preview and counts matches beyond stored evidence", () => {
  const subject = {
    key: "sc-domain:example.com",
    kind: "search_property",
    occurrence: "2026-10-28",
    scope: "web",
  } as const;
  const evidence = aiSearchAlertPreviewFixture(
    {
      current: { start: "2026-10-22", end: subject.occurrence },
      previous: { start: "2026-10-15", end: "2026-10-21" },
    },
    Array.from({ length: 100 }, (_, index) => ({
      earlier: 200,
      later: 150,
      page: `https://example.com/${index}`,
    })),
    AI_SEARCH_RULE_DEFAULTS,
    123,
  );
  render(<AiSearchAlertPages evidence={evidence} subject={subject} />);
  expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(8);
  expect(screen.getByText("+115 more pages")).toBeVisible();
  expect(screen.queryByText("https://example.com/8")).not.toBeInTheDocument();
});
