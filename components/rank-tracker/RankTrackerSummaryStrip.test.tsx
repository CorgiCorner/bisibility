import { renderWithShellMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RankTrackerSummaryStrip } from "./RankTrackerSummaryStrip";

describe("RankTrackerSummaryStrip", () => {
  it("renders tracked count, movers, average position, and distribution buckets", () => {
    render(
      <RankTrackerSummaryStrip
        tracked={{
          avgPosition: 10,
          checked: 42,
          declined: 3,
          improved: 14,
          lastCheckedAt: null,
          pos21Plus: 5,
          top11_20: 9,
          top3: 12,
          top4_10: 16,
          total: 42,
        }}
      />,
    );

    const strip = screen.getByTestId("rank-tracker-summary-strip");
    expect(strip).toHaveTextContent("42");
    expect(strip).toHaveTextContent("▲14");
    expect(strip).toHaveTextContent("▼3");
    expect(strip).toHaveTextContent("#10");
    expect(strip).toHaveTextContent("12");
    expect(strip).toHaveTextContent("16");
    expect(strip).toHaveTextContent("9");
    expect(strip).toHaveTextContent("5");
  });

  it("renders dash when average position is unavailable", () => {
    render(
      <RankTrackerSummaryStrip
        tracked={{
          avgPosition: null,
          checked: 0,
          declined: 0,
          improved: 0,
          lastCheckedAt: null,
          pos21Plus: 0,
          top11_20: 0,
          top3: 0,
          top4_10: 0,
          total: 2,
        }}
      />,
    );

    const strip = screen.getByTestId("rank-tracker-summary-strip");
    expect(strip).toHaveTextContent("2");
    expect(strip).toHaveTextContent("—");
  });
});
