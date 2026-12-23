import { renderWithResearchMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ResearchWeakSpots, WeakSpotCell } from "./ResearchWeakSpots";
import type { WeakSpotControls } from "./weak-spot-controls";
import { serpStrengthFixture, weakSpotStrengths } from "./weak-spots.test-fixtures";

function controls(overrides: Partial<WeakSpotControls> = {}): WeakSpotControls {
  return {
    busy: false,
    check: vi.fn(),
    dismissNotice: vi.fn(),
    notice: null,
    running: null,
    ...overrides,
  };
}

describe("WeakSpotCell", () => {
  it.each([
    ["an unchecked keyword", undefined, "Not checked"],
    ["unknown ranks", weakSpotStrengths.unknown, "Rank unknown"],
    ["an empty results page", serpStrengthFixture([]), "No weak spots"],
    ["only strong sites", weakSpotStrengths.hard, "No weak spots"],
  ])("labels %s without a count", (_name, serpStrength, label) => {
    const { container } = render(<WeakSpotCell serpStrength={serpStrength} threshold={100} />);
    expect(container.textContent).toBe(label);
  });

  it("follows the threshold and leaves the project's own site out", () => {
    const strength = serpStrengthFixture([20, 120, 160], { own: 1 });
    const { container, rerender } = render(
      <WeakSpotCell serpStrength={strength} threshold={100} />,
    );
    expect(container).toHaveTextContent("No weak spots");
    rerender(<WeakSpotCell serpStrength={strength} threshold={200} />);
    expect(container).toHaveTextContent("2 weakfrom #2");
  });

  it("replaces a stored value while the keyword is being checked", () => {
    const { container } = render(
      <WeakSpotCell running serpStrength={weakSpotStrengths.easy} threshold={100} />,
    );
    expect(container.textContent).toMatch(/^Checking weak spots$/);
  });
});

describe("ResearchWeakSpots", () => {
  it("offers a first check that may use a stored result", () => {
    const value = controls();
    render(<ResearchWeakSpots controls={value} keyword="home loan" threshold={100} />);
    fireEvent.click(screen.getByRole("button", { name: "Check this keyword" }));
    expect(value.check).toHaveBeenCalledWith(["home loan"], { fresh: false });
  });

  it("lists every site, marks weak ones and explains the number", () => {
    const value = controls();
    render(
      <ResearchWeakSpots
        controls={value}
        keyword="home loan"
        serpStrength={serpStrengthFixture([0, 500, null, 30], { own: 4, unresolved: 3 })}
        threshold={100}
      />,
    );
    expect(screen.getByText("1 weak site in the top 10, starting at #1.")).toBeInTheDocument();
    const [first, second, third, fourth] = screen.getAllByRole("listitem");
    expect(within(first).getByText("Weak")).toBeInTheDocument();
    expect(first.textContent).toMatch(/0$/);
    expect(within(second).queryByText("Weak")).not.toBeInTheDocument();
    expect(within(third).getByText("Address not available")).toBeInTheDocument();
    expect(within(third).getByText("Rank unknown")).toBeInTheDocument();
    expect(within(third).queryByText("Weak")).not.toBeInTheDocument();
    expect(
      within(fourth).getByText("Your site").closest("[data-status-chip-tone]"),
    ).toHaveAttribute("data-status-chip-tone", "neutral");
    expect(screen.getByText(/0 to 1000.*DataForSEO\. Checked Dec 7, 2026\./)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
    expect(value.check).toHaveBeenCalledWith(["home loan"], { fresh: true });
  });

  it("does not call a keyword hard while ranks are unknown", () => {
    const { rerender } = render(
      <ResearchWeakSpots
        keyword="home loan"
        serpStrength={weakSpotStrengths.unknown}
        threshold={100}
      />,
    );
    expect(screen.getByText(/Strength is unknown for 10 sites/)).toBeInTheDocument();
    expect(screen.queryByText(/No weak sites/)).not.toBeInTheDocument();
    rerender(
      <ResearchWeakSpots
        keyword="home loan"
        serpStrength={weakSpotStrengths.hard}
        threshold={100}
      />,
    );
    expect(screen.getByText(/No weak sites/)).toBeInTheDocument();
  });

  it("shows stored results without a paid button on read-only pages", () => {
    const { container, rerender } = render(
      <ResearchWeakSpots keyword="home loan" threshold={100} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ResearchWeakSpots
        keyword="home loan"
        serpStrength={weakSpotStrengths.easy}
        threshold={100}
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the notice for the open keyword beside its button", () => {
    const failure = { ok: false, reason: "rate_limited" } as const;
    const value = controls({ notice: { failure, keywords: ["home loan"], kind: "failure" } });
    const { rerender } = render(
      <ResearchWeakSpots controls={value} keyword="home loan" threshold={100} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Too many requests");
    rerender(<ResearchWeakSpots controls={value} keyword="other" threshold={100} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("explains a restricted provider account", () => {
    const failure = { ok: false, reason: "account_restricted" } as const;
    const value = controls({ notice: { failure, keywords: ["home loan"], kind: "failure" } });
    render(<ResearchWeakSpots controls={value} keyword="home loan" threshold={100} />);
    expect(screen.getByRole("status")).toHaveTextContent("DataForSEO account needs attention");
  });

  it("buys only the missing ranks when the stored check is incomplete", () => {
    const value = controls();
    render(
      <ResearchWeakSpots
        controls={value}
        keyword="home loan"
        serpStrength={{ ...weakSpotStrengths.unknown, ranksMissing: true }}
        threshold={100}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
    expect(value.check).toHaveBeenCalledWith(["home loan"], { fresh: false });
  });

  it("names the reason a run stopped instead of blaming missing ranks on the account", () => {
    const notice = {
      failed: 1,
      keywords: ["home loan"],
      kind: "result",
      ranksUnavailable: true,
      stopped: { ok: false, reason: "insufficient_credits" },
      total: 1,
    } as const;
    const value = controls({ notice: { ...notice, keywords: ["home loan"] } });
    render(<ResearchWeakSpots controls={value} keyword="home loan" threshold={100} />);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1 keyword could not be checked");
    expect(screen.getByRole("status")).toHaveTextContent("Not enough credits.");
    expect(screen.getByRole("status")).not.toHaveTextContent("Backlinks API");
  });
});
