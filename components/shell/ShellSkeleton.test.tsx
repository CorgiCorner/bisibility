import { navItemGroups, navItems } from "@/lib/nav/nav-items";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ShellSkeleton } from "./ShellSkeleton";

function rowCount() {
  return navItems("[project]").length;
}

describe("ShellSkeleton", () => {
  it("reserves 80px on tablet and 270px on desktop for an expanded preference", () => {
    render(
      <ShellSkeleton>
        <div>content</div>
      </ShellSkeleton>,
    );

    expect(screen.getByTestId("shell-skeleton")).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByTestId("shell-skeleton")).toHaveClass(
      "[--app-sidebar-width:0px]",
      "sm:grid",
      "sm:grid-cols-[var(--app-sidebar-width)_minmax(0,1fr)]",
      "sm:[--app-sidebar-width:80px]",
      "data-[collapsed=false]:lg:[--app-sidebar-width:270px]",
    );
    expect(screen.getByTestId("shell-skeleton-sidebar")).toHaveClass("lg:flex");
    const tablet = screen.getByTestId("shell-skeleton-tablet-sidebar");
    expect(tablet).toHaveClass("sm:max-lg:flex");
    expect(tablet.querySelectorAll(".h-9.w-9")).toHaveLength(rowCount());
  });

  it("reserves the collapsed rail width when the cookie says collapsed", () => {
    render(
      <ShellSkeleton collapsed>
        <div>content</div>
      </ShellSkeleton>,
    );

    expect(screen.getByTestId("shell-skeleton")).toHaveAttribute("data-collapsed", "true");
    expect(screen.getByTestId("shell-skeleton-sidebar")).toHaveClass("sm:flex");
    expect(screen.queryByTestId("shell-skeleton-tablet-sidebar")).toBeNull();
  });

  it("draws one expanded row per rail item on the same rhythm as Sidebar", () => {
    const { container } = render(
      <ShellSkeleton>
        <div>content</div>
      </ShellSkeleton>,
    );

    // Nav rows are 36px and inset 10px, the settled rhythm. The workspace trigger is NOT one
    // of them: it shares one 36px strip with search and collapse.
    const rows = container.querySelectorAll(".h-9.gap-2\\.5.pl-\\[1px\\]");
    expect(rows).toHaveLength(rowCount());
    const top = screen.getByTestId("shell-skeleton-sidebar").firstElementChild?.firstElementChild;
    expect(top).toHaveClass("h-9");

    // The fixed 30px leading slot is what puts the skeleton glyph on the settled rail's icon
    // axis. Without it the row lands 7px to the left and the shell jumps when data arrives.
    const slots = container.querySelectorAll(".h-\\[30px\\].w-\\[30px\\]");
    expect(slots.length).toBeGreaterThanOrEqual(rowCount());
  });

  it("draws the collapsed rail as 36px tiles on the settled rail icon axis", () => {
    const { container } = render(
      <ShellSkeleton collapsed>
        <div>content</div>
      </ShellSkeleton>,
    );

    const tiles = container.querySelectorAll(".h-9.w-9");
    // One 36px tile per nav row; the compact project favicon is deliberately smaller.
    expect(tiles).toHaveLength(rowCount());
    expect(container.querySelectorAll(".h-5.w-5")).toHaveLength(1);

    // Each row uses the explicit margin to hold the settled icon axis.
    expect(container.querySelectorAll(".ml-5\\.5")).toHaveLength(rowCount() + 1);
  });

  it("reserves one heading placeholder per rail group in both states", () => {
    const expanded = render(
      <ShellSkeleton>
        <div>content</div>
      </ShellSkeleton>,
    );
    const headings = expanded
      .getByTestId("shell-skeleton-sidebar")
      .querySelectorAll('[data-testid="shell-skeleton-nav-heading"]');
    expect(headings).toHaveLength(navItemGroups.length);
    // Same 28px box as the settled heading in Sidebar/SidebarNav: 14px top, a 10px line box
    // (asserted there as text-[10px] leading-none, here as the block's h-2.5), 4px bottom.
    for (const heading of headings) {
      expect(heading).toHaveClass("px-[11px]", "pt-3.5", "pb-1");
      expect(heading.querySelector(".h-2\\.5")).not.toBeNull();
    }
    expanded.unmount();

    // Collapsed the settled rail shows the group's 80px tag rather than nothing, so the
    // placeholder keeps the same box and centres its block across the same width.
    const collapsed = render(
      <ShellSkeleton collapsed>
        <div>content</div>
      </ShellSkeleton>,
    );
    const collapsedHeadings = collapsed.getAllByTestId("shell-skeleton-nav-heading");
    expect(collapsedHeadings).toHaveLength(navItemGroups.length);
    for (const heading of collapsedHeadings) {
      expect(heading).toHaveClass("w-20", "justify-center", "pt-3.5", "pb-1");
      expect(heading).not.toHaveClass("ml-5.5");
    }
  });

  it("reserves Dashboard before the headed rail groups", () => {
    const { container } = render(
      <ShellSkeleton>
        <div>content</div>
      </ShellSkeleton>,
    );

    const dashboard = container.querySelector(".h-9.gap-2\\.5.pl-\\[1px\\]");
    const modules = screen.getAllByTestId("shell-skeleton-nav-heading")[0];

    expect(dashboard?.compareDocumentPosition(modules)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("keeps utilities in the scrolling rail and leaves only the footer pinned", () => {
    const { container } = render(
      <ShellSkeleton collapsed>
        <div>content</div>
      </ShellSkeleton>,
    );

    const rail = screen.getByTestId("shell-skeleton-sidebar");
    const groups = Array.from(rail.children).map((child) => child.className);

    expect(groups).toHaveLength(3);
    expect(groups[1]).toContain("flex-1");
    expect(groups[1]).toContain("gap-0.5");
    expect(groups[1].includes("mt-auto")).toBe(false);
    // The footer remains pinned and centres its metadata in the collapsed rail.
    expect(groups[2]).toContain("justify-center");
    expect(container.querySelectorAll(".h-4.w-9")).toHaveLength(1);
  });

  it("keeps the expanded footer as the final pinned rail section", () => {
    render(
      <ShellSkeleton>
        <div>content</div>
      </ShellSkeleton>,
    );

    const rail = screen.getByTestId("shell-skeleton-sidebar");
    expect(rail.children[2].className).toContain("justify-between");
  });

  it("keeps the header frame and its three 32px controls", () => {
    const { container } = render(
      <ShellSkeleton>
        <div>content</div>
      </ShellSkeleton>,
    );

    const header = screen.getByTestId("shell-skeleton-header");
    expect(header).toHaveClass("border-b", "border-border");
    expect(header.querySelector(".size-9.sm\\:hidden")).toBeInTheDocument();
    expect(header.querySelector(".size-9.lg\\:hidden")).toBeInTheDocument();
    expect(container.querySelectorAll(".h-8.w-8.rounded-control")).toHaveLength(3);
  });

  it("uses the same navigation surface for the header and sidebar loader", () => {
    render(
      <ShellSkeleton>
        <div>content</div>
      </ShellSkeleton>,
    );

    const sidebar = screen.getByTestId("shell-skeleton-sidebar");
    expect(sidebar).toHaveClass("border-r", "border-border", "bg-bg-sidebar");
    expect(screen.getByTestId("shell-skeleton-header")).toHaveClass("bg-bg-sidebar");
    expect(sidebar).not.toHaveClass("animate-pulse");
  });

  it("hides decorative chrome individually without hiding the content slot or busy descendants", () => {
    const { container } = render(
      <ShellSkeleton>
        <div aria-busy="true">content</div>
      </ShellSkeleton>,
    );

    expect(screen.getByTestId("shell-skeleton").getAttribute("aria-hidden")).toBeNull();
    expect(screen.getByTestId("shell-skeleton-sidebar")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByTestId("shell-skeleton-header")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector('[aria-hidden="true"] [aria-busy="true"]')).toBeNull();
    expect(container.querySelectorAll("a, button, input, select, textarea")).toHaveLength(0);
  });

  it("renders the content skeleton in the shell's content slot", () => {
    render(
      <ShellSkeleton>
        <div data-testid="content">content</div>
      </ShellSkeleton>,
    );

    expect(screen.getByTestId("content")).toBeInTheDocument();
  });
});
