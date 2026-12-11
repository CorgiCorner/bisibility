import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OverviewKpiGrid } from "./OverviewKpiGrid";
import { overviewFixture } from "./overview-fixtures";

vi.mock("next-intl", () => ({
  useFormatter: () => ({ number: (value: number) => String(value) }),
  useTranslations: () => (key: string) => key,
}));

describe("OverviewKpiGrid", () => {
  it("renders responsive metric columns with single-pixel separators", () => {
    render(
      <OverviewKpiGrid
        kpis={[
          {
            id: "trackedKeywords",
            value: 2,
            delta: { kind: "awaitingFirstCheck" },
            deltaTone: "neutral",
          },
        ]}
        projectRef="prj_test"
        qualityReport={overviewFixture.qualityReport}
        visibilityCoverage={overviewFixture.visibilityCoverage}
      />,
    );
    const region = screen.getByRole("region", { name: "kpisAriaLabel" });
    const grid = region.firstElementChild;
    expect(grid).toHaveClass("grid", "grid-cols-1", "sm:grid-cols-2", "lg:grid-cols-4", "gap-px");
    expect(screen.getByText("trackedKeywords").className).not.toContain("truncate");
  });
});
