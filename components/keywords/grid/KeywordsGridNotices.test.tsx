import { ProjectRankTrackerMessages } from "@/components/rank-tracker/ProjectRankTrackerMessages";
import { ProjectWriteModeProvider } from "@/components/shell/ProjectWriteModeProvider";
import { render as renderDom, screen } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KeywordsGridNotices } from "./KeywordsGridNotices";

function render(children: ReactNode) {
  return renderDom(<ProjectRankTrackerMessages>{children}</ProjectRankTrackerMessages>);
}

function renderNotices(props: Partial<ComponentProps<typeof KeywordsGridNotices>> = {}) {
  return render(<KeywordsGridNotices checkStates={[]} projectId="prj_1" {...props} />);
}

describe("KeywordsGridNotices", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  it("shows running-check guidance and links to the current Runs workspace", () => {
    renderNotices({ checkStates: ["running"] });

    expect(screen.getByText("Rank checks are running.")).toBeInTheDocument();
    expect(
      screen.getByText("Ranking data will appear after the running checks finish."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View check runs" })).toHaveAttribute(
      "href",
      "/app/prj_1/runs",
    );
  });

  it.each([
    { states: [] },
    { states: ["never_checked"] },
    { states: ["never_checked", "never_checked"] },
  ] as const)("reserves no notice surface for unchecked state $states", ({ states }) => {
    const { container } = renderNotices({ checkStates: [...states] });
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText(/ready for the first rank check/)).not.toBeInTheDocument();
  });

  it("shows the migration hold instead of claiming checks are queued", () => {
    render(
      <ProjectWriteModeProvider projectRef="prj_1" writeMode="migration_hold">
        <KeywordsGridNotices checkStates={["never_checked"]} projectId="prj_1" />
      </ProjectWriteModeProvider>,
    );

    expect(screen.getByText("Rank checks paused - migration hold.")).toBeInTheDocument();
    expect(screen.queryByText(/first check pending/i)).not.toBeInTheDocument();
  });
});
