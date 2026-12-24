import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SavedKeywordsEmptyState } from "./SavedKeywordsEmptyState";

describe("SavedKeywordsEmptyState", () => {
  it("uses the shared empty state with one secondary action", () => {
    const { container } = render(
      <SavedKeywordsEmptyState
        copy={{
          browseResearch: "Find keyword ideas",
          emptyDescription: "Keep keyword ideas here until you’re ready to track them.",
          emptyTitle: "Nothing saved yet",
        }}
        projectRef="prj_1"
      />,
    );

    expect(container.querySelector("[data-empty-state]")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Nothing saved yet" })).toBeInTheDocument();
    expect(
      screen.getByText("Keep keyword ideas here until you’re ready to track them."),
    ).toBeInTheDocument();
    const ideas = screen.getByRole("link", { name: "Find keyword ideas" });
    expect(ideas).toHaveAttribute("href", "/app/prj_1/keyword-research");
    expect(ideas).toHaveAttribute("data-variant", "secondary");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
