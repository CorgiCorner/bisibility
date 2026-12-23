import { renderWithShellMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SidebarFooter } from "./SidebarFooter";

describe("SidebarFooter", () => {
  it("carries only the version, with the account control now living in the app header", () => {
    render(<SidebarFooter version="1.2.3" />);

    expect(screen.getByText("v1.2.3")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Account menu" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Docs and self-hosting/ })).toBeNull();
  });

  it("keeps the version aligned to the footer end in the expanded rail", () => {
    render(<SidebarFooter version="1.2.3" />);

    // The line is a fixed 16px flex row in both states, so alignment is justification, not
    // text-align: an auto-height line box differed by ~2px between the two font sizes and
    // pushed the mt-auto utility group above it.
    expect(screen.getByText("v1.2.3")).toHaveClass("ml-auto", "text-[10px]", "h-4");
  });

  it("still shows the version in the collapsed rail, centred and a step smaller", () => {
    render(<SidebarFooter collapsed version="1.2.3" />);

    const line = screen.getByText("v1.2.3");
    expect(line).toBeVisible();
    expect(line).toHaveClass("justify-center", "text-[9px]", "h-4");
    expect(line).not.toHaveClass("ml-auto");
  });

  it("separates the footer from navigation with a 12px top inset", () => {
    const { container } = render(<SidebarFooter showBrand version="1.2.3" />);

    expect(container.firstElementChild).toHaveClass("pt-3");
  });

  it("adds a muted footer lockup only while the rail is expanded", () => {
    const expanded = render(<SidebarFooter showBrand version="1.2.3" />);

    expect(expanded.getByText("bisibility")).toBeVisible();
    expect(expanded.getByText("bisibility").parentElement).toHaveInlineStyle({
      color: "var(--fg-muted)",
    });
    expect(
      expanded.getByText("bisibility").closest("span")?.parentElement?.parentElement,
    ).toHaveClass("ml-[7px]", "inline-flex");
    expanded.unmount();

    render(<SidebarFooter collapsed showBrand version="1.2.3" />);
    expect(screen.queryByText("bisibility")).toBeNull();
    expect(screen.getByText("v1.2.3")).toBeVisible();
  });

  it("renders nothing when neither a desktop brand nor version is requested", () => {
    const { container } = render(<SidebarFooter />);

    expect(container).toBeEmptyDOMElement();
  });
  it("places the expired account's Free badge above the version in the collapsed rail", () => {
    render(
      <SidebarFooter
        collapsed
        planStatus={{ kind: "free", href: null }}
        projectRef="prj_test"
        showHostedLinks
        version="0.50.0"
      />,
    );
    const badge = screen.getByRole("link", { name: "Free" });
    expect(badge).toHaveAttribute("href", "/app/prj_test/settings/billing");
    expect(badge.nextElementSibling).toBe(screen.getByText("v0.50.0"));
  });
  it("does not show a trial in self-hosted chrome even when a status was supplied", () => {
    const view = render(
      <SidebarFooter
        showBrand
        version="1.2.3"
        projectRef="prj_test"
        planStatus={{ kind: "trial", days: 7 }}
        showHostedLinks={false}
      />,
    );
    expect(screen.queryByText(/Trial/)).toBeNull();
    view.rerender(
      <SidebarFooter
        showBrand
        version="1.2.3"
        projectRef="prj_test"
        planStatus={{ kind: "trial", days: 7 }}
        showHostedLinks
      />,
    );
    expect(screen.getByText(/Trial/)).toBeVisible();
  });
});
