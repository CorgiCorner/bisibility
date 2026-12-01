import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OverviewCoverageSummary } from "./OverviewCoverageSummary";
import { ProjectDashboardMessages } from "./ProjectDashboardMessages";
import { measuredOverviewReport, unmeasuredOverviewReport } from "./quality-test-fixture";
import type { OverviewKpi } from "./types";

const projectRef = "prj_abcdefghijklmnopqrstuvwx";
const runPublicId = "rcr_abcdefghijklmnopqrstuvwx";

function show(expected = 0, emptyProject = true, measured = false, delta?: OverviewKpi["delta"]) {
  const baseReport = measured ? measuredOverviewReport([3, 8]) : unmeasuredOverviewReport(expected);
  const report = { ...baseReport, counts: { ...baseReport.counts, expected } };
  return render(
    <ProjectDashboardMessages>
      <OverviewCoverageSummary
        report={report}
        emptyProject={emptyProject}
        projectRef={projectRef}
        kpis={delta ? [{ delta, deltaTone: "negative", id: "averagePosition", value: null }] : []}
      />
    </ProjectDashboardMessages>,
  );
}

describe("dashboard coverage summary", () => {
  it("gives an empty project a next step without technical counters or a snapshot date", () => {
    const { container } = show();
    expect(screen.getByText("Add keywords to see your rankings here.")).toBeVisible();
    expect(container.querySelector("[data-coverage-message] > p")?.textContent).not.toMatch(
      /resolved|comparable pairs|freshness/i,
    );
    expect(container.querySelector("time")).toBeNull();
  });
  it("distinguishes an empty selection from an empty project", () => {
    show(0, false);
    expect(screen.getByText("No keywords match this view.")).toBeVisible();
  });
  it("shows a card while waiting for the first usable result", () => {
    const { container } = show(3, false);
    expect(
      screen.getByRole("heading", { name: "No ranking data yet" }).closest("[data-slot='card']"),
    ).not.toBeNull();
    expect(
      screen.getByText("Rankings will appear here after a check returns usable results."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /Explain/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.querySelector("time")).toBeNull();
  });
  it("explains the failure and links to the exact check run", () => {
    show(3, false, false, { kind: "firstCheckFailed", runPublicId });
    expect(
      screen.getByText(
        "The first ranking check failed, so there are no results to show for this view.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "View check details" })).toHaveAttribute(
      "href",
      `/app/${projectRef}/runs/rank-checks/${runPublicId}`,
    );
  });
  it("labels the failed-run history fallback separately", () => {
    show(3, false, false, { kind: "firstCheckFailed" });
    expect(screen.getByText(/The first ranking check failed/)).toBeVisible();
    expect(screen.queryByRole("link", { name: "View check details" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View failed runs" })).toHaveAttribute(
      "href",
      `/app/${projectRef}/runs?view=runs&source=rank_checks&status=failed`,
    );
  });
  it("keeps the compact summary, help and snapshot date for partial coverage", () => {
    const { container } = show(3, false, true);
    expect(screen.getByText("Results available for 2 of 3 keywords.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Explain: Data quality and coverage" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "No ranking data yet" })).not.toBeInTheDocument();
    expect(container.querySelector("time")).not.toBeNull();
  });
});
