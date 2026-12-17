import { ProjectWriteModeProvider } from "@/components/shell/ProjectWriteModeProvider";
import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { RetrievedResults } from "@/lib/checks/contract";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RetrievedResultsLadder } from "./RetrievedResultsLadder";

const refresh = vi.fn();

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh }),
}));

const sampleResults: Extract<RetrievedResults, { tier: "full" }> = {
  checkId: "check_1",
  checkedAt: "2026-12-17T00:00:00Z",
  provider: "dataforseo",
  providerLabel: "DataForSEO",
  tier: "full",
  requestedDepth: 3,
  retrievedPositions: 3,
  trackedPosition: 1,
  stoppedAtResult: false,
  features: [],
  aiOverview: null,
  fullDetailUntil: null,
  rows: [
    {
      position: 1,
      domain: "mysite.com",
      url: "https://mysite.com",
      title: "My Site",
      tracked: true,
    },
    {
      position: 2,
      domain: "tracked-rival.com",
      url: "https://tracked-rival.com",
      title: "Tracked Rival",
      tracked: false,
    },
    {
      position: 3,
      domain: "www.new-rival.com",
      url: "https://www.new-rival.com/guide",
      title: "New Rival",
      tracked: false,
    },
  ],
};

describe("RetrievedResultsLadder competitor tracking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows Your site, Competitor link to Keyword Gap, and 1-click Track button", async () => {
    const addCompetitorAction = vi.fn(async () => ({ ok: true }));
    render(
      <RetrievedResultsLadder
        addCompetitorAction={addCompetitorAction}
        canCreateCompetitor
        competitors={[{ domain: "tracked-rival.com", label: "Tracked Rival", publicId: "cmp_1" }]}
        ownDomain="mysite.com"
        projectRef="prj_123"
        results={sampleResults}
      />,
    );

    expect(screen.getByText("Your site")).toBeVisible();
    expect(screen.getByRole("link", { name: "Competitor" })).toHaveAttribute(
      "href",
      "/app/prj_123/competitors?tab=gap&view=&rival=tracked-rival.com",
    );

    fireEvent.click(screen.getByRole("button", { name: "Track" }));
    await waitFor(() =>
      expect(addCompetitorAction).toHaveBeenCalledWith({
        domain: "new-rival.com",
        projectId: "prj_123",
      }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.getAllByRole("link", { name: "Competitor" })).toHaveLength(2);
  });

  it("hides Track button when project is readOnly or permission is absent", () => {
    const addCompetitorAction = vi.fn();
    render(
      <ProjectWriteModeProvider
        projectRef="prj_123"
        writeMode="migrated"
        reasons={{ migrated: "Read only", migration_hold: "Hold" }}
      >
        <RetrievedResultsLadder
          addCompetitorAction={addCompetitorAction}
          canCreateCompetitor
          projectRef="prj_123"
          results={sampleResults}
        />
      </ProjectWriteModeProvider>,
    );

    expect(screen.queryByRole("button", { name: "Track" })).toBeNull();
  });

  it("handles capacity limit denials without rendering a duplicate inline error", async () => {
    const addCompetitorAction = vi.fn(async () => ({
      ok: false as const,
      capacityFailure: { code: "plan_limit_reached" as const, message: "Limit reached" },
    }));
    render(
      <RetrievedResultsLadder
        addCompetitorAction={addCompetitorAction}
        canCreateCompetitor
        projectRef="prj_123"
        results={sampleResults}
      />,
    );

    const trackButtons = screen.getAllByRole("button", { name: "Track" });
    fireEvent.click(trackButtons[0]);
    await waitFor(() => expect(addCompetitorAction).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Track" })[0]).toBeEnabled();
  });
});
