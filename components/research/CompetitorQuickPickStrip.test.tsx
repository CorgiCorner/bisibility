import { renderWithSharedMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CompetitorQuickPickStrip } from "./CompetitorQuickPickStrip";

describe("CompetitorQuickPickStrip", () => {
  it("renders the project domain and tracked competitor chips, deduplicating and excluding own site", () => {
    const onSelectDomain = vi.fn();
    render(
      <CompetitorQuickPickStrip
        activeTarget="https://www.rival-a.com/blog"
        competitorDomains={[
          "https://www.tickward.com",
          "rival-a.com",
          "https://Rival-A.com/",
          "rival-b.com",
        ]}
        onSelectDomain={onSelectDomain}
        projectDomain="tickward.com"
      />,
    );

    const yourSiteBtn = screen.getByRole("button", { name: /Your site/i });
    expect(yourSiteBtn).toHaveAttribute("aria-pressed", "false");
    const rivalABtn = screen.getByRole("button", { name: "rival-a.com" });
    expect(rivalABtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("button", { name: "rival-a.com" })).toHaveLength(1);

    fireEvent.click(rivalABtn);
    expect(onSelectDomain).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "rival-b.com" }));
    expect(onSelectDomain).toHaveBeenCalledWith("rival-b.com");

    fireEvent.click(yourSiteBtn);
    expect(onSelectDomain).toHaveBeenCalledWith("tickward.com");
  });

  it("ignores clicks and disables domain chips when disabled", () => {
    const onSelectDomain = vi.fn();
    render(
      <CompetitorQuickPickStrip
        activeTarget="tickward.com"
        competitorDomains={["rival-a.com"]}
        disabled
        onSelectDomain={onSelectDomain}
        projectDomain="tickward.com"
      />,
    );

    const yourSiteBtn = screen.getByRole("button", { name: /Your site/i });
    const rivalABtn = screen.getByRole("button", { name: "rival-a.com" });
    expect(yourSiteBtn).toBeDisabled();
    expect(rivalABtn).toBeDisabled();
    fireEvent.click(rivalABtn);
    expect(onSelectDomain).not.toHaveBeenCalled();
  });

  it("collapses overflow beyond 6 competitors with a +N more toggle", () => {
    render(
      <CompetitorQuickPickStrip
        competitorDomains={Array.from({ length: 8 }, (_, index) => `comp-${index + 1}.com`)}
        onSelectDomain={vi.fn()}
        projectDomain="own.com"
      />,
    );

    expect(screen.getByRole("button", { name: "comp-6.com" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "comp-7.com" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+2 more" }));
    expect(screen.getByRole("button", { name: "comp-7.com" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "comp-8.com" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show less" })).toBeInTheDocument();
  });
});
