import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { MarketGridViewRow } from "@/lib/keywords/market-grid-model";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RankTrackerCompetitorBar } from "./RankTrackerCompetitorBar";

const replace = vi.fn();
const searchParamsValue = { value: "page=2" };

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(searchParamsValue.value),
}));

function makeRow(id: string, position: number | null): MarketGridViewRow {
  return {
    id,
    keyword: id,
    hasRankData: position !== null,
    position: position ?? 0,
    rankQuality: {
      current: position !== null ? { id: `chk_${id}`, evidence: "positive", position } : null,
    },
  } as unknown as MarketGridViewRow;
}

describe("RankTrackerCompetitorBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsValue.value = "page=2";
  });

  it("navigates with ?compare=... and updates filter pills and Keyword Gap link", () => {
    const onFilterChange = vi.fn();
    const options = [{ publicId: "cmp_1", domain: "ahrefs.com", label: "Ahrefs" }];
    const rows = [makeRow("kw_1", 2), makeRow("kw_2", 9), makeRow("kw_3", null)];
    const comparison = {
      competitor: options[0],
      factsByKeywordId: {
        kw_1: { inMarket: true, position: 6, url: null },
        kw_2: { inMarket: true, position: 3, url: null },
        kw_3: { inMarket: true, position: 4, url: null },
      },
    };

    const { rerender } = render(
      <RankTrackerCompetitorBar
        activeFilter="all"
        basePath="/app/prj_1/rank-tracker"
        comparison={null}
        onFilterChange={onFilterChange}
        options={options}
        projectId="prj_1"
        rows={rows}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Select competitor" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Ahrefs (ahrefs.com)" }));
    expect(replace).toHaveBeenCalledWith("/app/prj_1/rank-tracker?page=2&compare=cmp_1");
    expect(onFilterChange).toHaveBeenCalledWith("all");

    rerender(
      <RankTrackerCompetitorBar
        activeFilter="all"
        basePath="/app/prj_1/rank-tracker"
        comparison={comparison}
        onFilterChange={onFilterChange}
        options={options}
        projectId="prj_1"
        rows={rows}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Rival beats you (2)" }));
    expect(onFilterChange).toHaveBeenCalledWith("outranks");
    expect(screen.getByRole("button", { name: "Rival only (1)" })).toBeVisible();
    expect(screen.getByRole("button", { name: "You lead (1)" })).toBeVisible();
    expect(screen.getByRole("link", { name: /Keyword Gap/ })).toHaveAttribute(
      "href",
      "/app/prj_1/competitors?tab=gap&view=&rival=ahrefs.com",
    );
  });
});
