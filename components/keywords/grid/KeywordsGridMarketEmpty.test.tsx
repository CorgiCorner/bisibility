import { ProjectRankTrackerMessages } from "@/components/rank-tracker/ProjectRankTrackerMessages";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KeywordsGridMarketEmpty } from "./KeywordsGridMarketEmpty";

function renderEmpty() {
  render(
    <ProjectRankTrackerMessages>
      <KeywordsGridMarketEmpty dialogs={null} marketLabel="Germany / German" projectRef="prj_1" />
    </ProjectRankTrackerMessages>,
  );
}

describe("KeywordsGridMarketEmpty", () => {
  it("says the market is empty in that market's own terms", () => {
    renderEmpty();

    expect(
      screen.getByRole("heading", { name: "No keywords in Germany / German yet" }),
    ).toBeInTheDocument();
  });

  it("offers only the way in from another market and leaves adding to the header", () => {
    renderEmpty();

    const copy = screen.getByRole("link", { name: "Copy keywords from another market" });
    expect(copy).toHaveAttribute("href", "/app/prj_1/rank-tracker");
    expect(copy).toHaveAttribute("data-variant", "secondary");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
