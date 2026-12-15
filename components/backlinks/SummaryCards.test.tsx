import { renderWithBacklinksMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { backlinksSnapshotFixture } from "./backlinks-fixtures";
import { SummaryCards } from "./SummaryCards";

describe("SummaryCards", () => {
  it("derives both 30d badges from the latest history month", () => {
    render(
      <SummaryCards
        history={backlinksSnapshotFixture.history}
        summary={backlinksSnapshotFixture.summary}
      />,
    );

    expect(screen.getByText("+34 / 30d")).toBeInTheDocument();
    expect(screen.getByText("+2 / 30d")).toBeInTheDocument();
    expect(screen.queryByText("+900 / 30d")).not.toBeInTheDocument();
    for (const chart of screen.getAllByRole("img", { name: /12 month trend/ })) {
      expect(chart).toHaveStyle({ width: "100%" });
    }
  });

  it("computes the 12 month net and biggest-loss footer from history", () => {
    render(
      <SummaryCards
        history={backlinksSnapshotFixture.history}
        summary={backlinksSnapshotFixture.summary}
      />,
    );

    expect(screen.getByText("+257")).toBeInTheDocument();
    expect(screen.getByText(/biggest loss: 14 in Apr/)).toBeInTheDocument();
  });
});

it("does not manufacture zero history metrics when the history request failed or history is empty", () => {
  const { rerender } = render(
    <SummaryCards history={[]} historyUnavailable summary={backlinksSnapshotFixture.summary} />,
  );
  expect(screen.queryByRole("region", { name: "New vs lost" })).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Backlink totals" })).toBeInTheDocument();
  expect(screen.queryByText(/\/ 30d/)).not.toBeInTheDocument();

  rerender(<SummaryCards history={[]} summary={backlinksSnapshotFixture.summary} />);
  expect(screen.queryByRole("region", { name: "New vs lost" })).not.toBeInTheDocument();
  expect(screen.queryByText(/biggest loss/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/\/ 30d/)).not.toBeInTheDocument();

  rerender(
    <SummaryCards
      history={[backlinksSnapshotFixture.history[0]]}
      summary={backlinksSnapshotFixture.summary}
    />,
  );
  expect(screen.getByText(/links in 1 month\b/)).toBeInTheDocument();
  expect(screen.queryByText(/1 months/)).not.toBeInTheDocument();
});
