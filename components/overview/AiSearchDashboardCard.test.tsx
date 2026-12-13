import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AiSearchDashboardCard } from "./AiSearchDashboardCard";
import { Ready } from "./AiSearchDashboardCard.stories";
import { ProjectDashboardMessages } from "./ProjectDashboardMessages";

describe("AI Search dashboard widget", () => {
  it.each([
    ["noProperty", "Connect Google Search Console"],
    ["importing", "AI Search data is still importing."],
    ["empty", "No AI clicks or impressions in this window."],
  ] as const)("shows the %s state without fabricated metrics", (status, copy) => {
    render(
      <ProjectDashboardMessages>
        <AiSearchDashboardCard model={{ status }} projectRef="prj_1" />
      </ProjectDashboardMessages>,
    );
    expect(screen.getByText(copy)).toBeVisible();
    expect(screen.queryByText("AI clicks")).toBeNull();
    expect(screen.getByRole("link", { name: "Open report" })).toHaveAttribute(
      "href",
      "/app/prj_1/search-console?tab=ai-search",
    );
  });

  it("shows stored AI-only counts, Web share, equal-window trend and top riser", () => {
    const model = Ready.args?.model;
    if (!model) throw new Error("Missing ready widget fixture");
    render(
      <ProjectDashboardMessages>
        <AiSearchDashboardCard model={model} projectRef="prj_1" />
      </ProjectDashboardMessages>,
    );
    for (const copy of ["120", "2,000", "24%", "+50%", "+25%", "+150%", "Top rising page"])
      expect(screen.getByText(copy)).toBeVisible();
    expect(screen.getByText(/previous equal window/)).toBeVisible();
  });
});
