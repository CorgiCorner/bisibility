import { renderWithCompetitorsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { CompetitorDiscoveryEvidenceItem } from "@/lib/competitors/types";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SerpDetectedCompetitorsCard } from "./SerpDetectedCompetitorsCard";

const evidenceFixture: CompetitorDiscoveryEvidenceItem[] = [
  {
    bestPosition: 2,
    domain: "direct-rival.io",
    kind: "competitor",
    nonBrandSeenOn: 4,
    of: 10,
    seenOn: 5,
  },
  {
    bestPosition: 6,
    domain: "niche-blog.com",
    kind: "other",
    nonBrandSeenOn: 1,
    of: 10,
    seenOn: 1,
  },
  {
    bestPosition: 1,
    domain: "reddit.com",
    kind: "platform",
    nonBrandSeenOn: 8,
    of: 10,
    seenOn: 8,
  },
];

describe("SerpDetectedCompetitorsCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hides platform domains by default and reveals them via explicit toggle", () => {
    render(
      <SerpDetectedCompetitorsCard
        canCreate
        canUpdate
        confirmAction={vi.fn()}
        dismissAction={vi.fn()}
        evidence={evidenceFixture}
        projectId="prj_1"
        projectRef="prj_1"
      />,
    );

    expect(screen.getByRole("link", { name: "direct-rival.io" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "niche-blog.com" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "reddit.com" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Show platforms \(1\)/i }));
    expect(screen.getByRole("link", { name: "reddit.com" })).toBeInTheDocument();
  });

  it("supports tracking and dismissing suggestions via server actions", async () => {
    const confirmAction = vi.fn().mockResolvedValue({ domain: "direct-rival.io" });
    const dismissAction = vi.fn().mockResolvedValue({ dismissed: true });

    render(
      <SerpDetectedCompetitorsCard
        canCreate
        canUpdate
        confirmAction={confirmAction}
        dismissAction={dismissAction}
        evidence={evidenceFixture}
        projectId="prj_1"
        projectRef="prj_1"
      />,
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[0]);
    await waitFor(() =>
      expect(confirmAction).toHaveBeenCalledWith({
        domain: "direct-rival.io",
        projectId: "prj_1",
      }),
    );
    expect(routerMock.refresh).toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "Dismiss" })[0]);
    await waitFor(() =>
      expect(dismissAction).toHaveBeenCalledWith({
        domain: "niche-blog.com",
        projectId: "prj_1",
      }),
    );
  });

  it("keeps rows visible and surfaces an error on capacity denial", async () => {
    const confirmAction = vi.fn().mockResolvedValue({
      ok: false,
      capacityFailure: { code: "plan_limit_reached", message: "Competitor limit reached." },
    });

    render(
      <SerpDetectedCompetitorsCard
        canCreate
        canUpdate
        confirmAction={confirmAction}
        dismissAction={vi.fn()}
        evidence={evidenceFixture}
        projectId="prj_1"
        projectRef="prj_1"
      />,
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[0]);
    expect(await screen.findByText(/could not be added/i)).toBeVisible();
    expect(screen.getByRole("link", { name: "direct-rival.io" })).toBeInTheDocument();
    expect(routerMock.refresh).not.toHaveBeenCalled();
  });
});
