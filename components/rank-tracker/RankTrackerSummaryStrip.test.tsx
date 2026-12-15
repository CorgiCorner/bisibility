import { renderWithShellMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
    expect(strip).toHaveTextContent("Avg. position-");
  });

  it("renders interactive mover buttons and filtered indicator when wired", () => {
    const onToggleChange = vi.fn();
    render(
      <RankTrackerSummaryStrip
        activeChange="up"
        filtered
        onToggleChange={onToggleChange}
        tracked={{
          avgPosition: 5,
          checked: 3,
          declined: 0,
          improved: 2,
          lastCheckedAt: null,
          pos21Plus: 0,
          top11_20: 1,
          top3: 1,
          top4_10: 1,
          total: 3,
        }}
      />,
    );

    expect(screen.getByText("Filtered")).toBeInTheDocument();
    const improvedBtn = screen.getByRole("button", { name: "Filter improved keywords (2)" });
    const declinedBtn = screen.getByRole("button", { name: "Filter declined keywords (0)" });
    expect(improvedBtn).toHaveAttribute("aria-pressed", "true");
    expect(declinedBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(declinedBtn);
    expect(onToggleChange).toHaveBeenCalledWith("down");
  });
});
