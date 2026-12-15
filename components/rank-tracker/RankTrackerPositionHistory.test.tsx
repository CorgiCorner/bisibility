import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RankTrackerPositionHistory } from "./RankTrackerPositionHistory";

const series = [
  { date: "2026-12-10", top3: 2, top4_10: 4, top11_20: 1, top21_50: 3, pos51Plus: 1 },
  { date: "2026-12-11", top3: 3, top4_10: 3, top11_20: 2, top21_50: 2, pos51Plus: 1 },
];

describe("RankTrackerPositionHistory", () => {
  it("toggles collapsible chart, switches range, and filters by position band", () => {
    const onTogglePositionBucket = vi.fn();
    render(
      <RankTrackerPositionHistory
        activePositions={["4-10"]}
        onTogglePositionBucket={onTogglePositionBucket}
        series={series}
      />,
    );

    const toggle = screen.getByRole("button", { name: "Position history" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("button", { name: "7d" }));
    expect(screen.getByRole("button", { name: "7d" })).toHaveAttribute("aria-pressed", "true");

    const bandBtn = screen.getByRole("button", { name: "#4-10" });
    expect(bandBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "#1-3" }));
    expect(onTogglePositionBucket).toHaveBeenCalledWith("top3");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});
