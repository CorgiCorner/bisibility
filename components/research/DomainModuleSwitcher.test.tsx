import { renderWithSharedMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DomainModuleSwitcher } from "./DomainModuleSwitcher";

describe("DomainModuleSwitcher", () => {
  it("normalizes the target host and links Domain Overview, Backlinks, and Competitors", () => {
    render(
      <DomainModuleSwitcher
        active="domain-overview"
        projectRef="prj_1"
        target="https://tickward.com/en/timers?foo=bar"
      />,
    );

    expect(screen.getByText("tickward.com")).toBeInTheDocument();

    const overviewLink = screen.getByRole("link", { name: "Domain Overview" });
    expect(overviewLink).toHaveAttribute("aria-current", "page");
    expect(overviewLink).toHaveAttribute("href", "/app/prj_1/domain-overview?domain=tickward.com");

    const backlinksLink = screen.getByRole("link", { name: "Backlinks" });
    expect(backlinksLink).not.toHaveAttribute("aria-current");
    expect(backlinksLink).toHaveAttribute(
      "href",
      "/app/prj_1/backlinks?target=tickward.com&scope=site",
    );

    const competitorsLink = screen.getByRole("link", { name: "Competitors" });
    expect(competitorsLink).toHaveAttribute("href", "/app/prj_1/competitors");
  });

  it("preserves tracked rival context and allows 1-click tracking for untracked external domains", async () => {
    const addCompetitorAction = vi.fn().mockResolvedValue({ domain: "rival.com", id: "cmp_1" });
    render(
      <DomainModuleSwitcher
        active="backlinks"
        addCompetitorAction={addCompetitorAction}
        canTrackCompetitor
        competitorDomains={["known.com"]}
        projectDomain="tickward.com"
        projectRef="prj_1"
        target="https://www.rival.com/pricing"
      />,
    );

    expect(screen.getByRole("link", { name: "Competitors" })).toHaveAttribute(
      "href",
      "/app/prj_1/competitors?tab=discover",
    );
    const trackBtn = screen.getByRole("button", { name: "Track competitor" });
    fireEvent.click(trackBtn);

    await waitFor(() =>
      expect(addCompetitorAction).toHaveBeenCalledWith({
        domain: "rival.com",
        projectId: "prj_1",
      }),
    );
    expect(await screen.findByText("Tracked")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Competitors" })).toHaveAttribute(
      "href",
      "/app/prj_1/competitors?tab=gap&view=&rival=rival.com",
    );
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it("shows localized error feedback and refreshes when 1-click tracking fails unexpectedly", async () => {
    const addCompetitorAction = vi
      .fn()
      .mockRejectedValue(new Error("This competitor is already managed."));
    render(
      <DomainModuleSwitcher
        active="domain-overview"
        addCompetitorAction={addCompetitorAction}
        canTrackCompetitor
        competitorDomains={[]}
        projectDomain="tickward.com"
        projectRef="prj_1"
        target="rival.com"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Track competitor" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not add competitor. Refresh and try again.",
    );
    expect(routerMock.refresh).toHaveBeenCalled();
  });

  it("shows Tracked badge without a Track button for an already tracked competitor", () => {
    render(
      <DomainModuleSwitcher
        active="domain-overview"
        addCompetitorAction={vi.fn()}
        canTrackCompetitor
        competitorDomains={["known.com"]}
        projectDomain="tickward.com"
        projectRef="prj_1"
        target="known.com"
      />,
    );

    expect(screen.getByText("Tracked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Track competitor" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Competitors" })).toHaveAttribute(
      "href",
      "/app/prj_1/competitors?tab=gap&view=&rival=known.com",
    );
  });

  it("renders plain module links when no domain target is provided", () => {
    render(<DomainModuleSwitcher active="backlinks" projectRef="prj_1" />);

    expect(screen.getByRole("link", { name: "Domain Overview" })).toHaveAttribute(
      "href",
      "/app/prj_1/domain-overview",
    );
    expect(screen.getByRole("link", { name: "Backlinks" })).toHaveAttribute("aria-current", "page");
  });
});
