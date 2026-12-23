import { mockWorkspaces } from "@/components/shell/workspaces.mock";
import { renderWithShellMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { setNavigationState } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

vi.mock("@/components/ui/Tooltip", () => import("@/tests/tooltip-stub"));

beforeEach(() => {
  setNavigationState({ pathname: "/app/prj_1/dashboard" });
});

describe("WorkspaceSwitcher", () => {
  it.each([true, false])(
    "renders project creation when the actor-owned capability is %s",
    async (canCreateWorkspace) => {
      render(
        <WorkspaceSwitcher
          activeProjectId={mockWorkspaces[0].id}
          canCreateWorkspace={canCreateWorkspace}
          workspaces={mockWorkspaces}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "Switch project" }));
      await screen.findByRole("menu", { name: "Projects" });

      expect(screen.getAllByText(mockWorkspaces[0].name).length).toBeGreaterThan(0);
      expect(screen.getByRole("menuitem", { name: "All projects" })).toHaveAttribute(
        "href",
        "/app/projects",
      );
      expect(Boolean(screen.queryByRole("menuitem", { name: "Create project" }))).toBe(
        canCreateWorkspace,
      );
      expect(Boolean(screen.queryByText("Collaborate with others in a new project"))).toBe(
        canCreateWorkspace,
      );
      // The rail already carries Settings and it points at this same screen. The switcher is
      // for changing project, not a second door into the same page.
      expect(screen.queryByRole("menuitem", { name: "Project settings" })).toBeNull();
      expect(
        screen.getByRole("menuitem", { name: new RegExp(mockWorkspaces[1].name) }),
      ).toHaveAttribute("href", `/app/${mockWorkspaces[1].publicId}/dashboard`);
    },
  );

  it("renders the search header and Escape hint", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch project" }));

    const search = await screen.findByPlaceholderText("Find project...");
    expect(search).toHaveAttribute("type", "search");
    expect(search).toHaveClass("[&::-webkit-search-cancel-button]:hidden");
    expect(search).toHaveFocus();
    expect(search.parentElement).not.toHaveAttribute("tabindex");
    expect(screen.getByText("Esc")).toBeInTheDocument();
  });

  it("filters projects case-insensitively by name and domain", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch project" }));
    const search = await screen.findByPlaceholderText("Find project...");

    fireEvent.change(search, { target: { value: "vEgA lAbS" } });
    expect(screen.getByRole("menuitem", { name: /Vega Labs/ })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /newsite\.dev/ })).toBeNull();

    fireEvent.change(search, { target: { value: "LABS.COM" } });
    expect(screen.getByRole("menuitem", { name: /Vega Labs/ })).toBeInTheDocument();
  });

  it("shows the empty project copy while keeping Create project available", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch project" }));
    fireEvent.change(await screen.findByPlaceholderText("Find project..."), {
      target: { value: "no matching project" },
    });

    expect(
      screen.getByText("Projects you create and join appear here for quick context switching."),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Create project" })).toBeInTheDocument();
  });

  it("closes with Escape from search and resets the query before reopening", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    fireEvent.click(trigger);
    const search = await screen.findByPlaceholderText("Find project...");
    fireEvent.change(search, { target: { value: "vega" } });
    fireEvent.keyDown(search, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("menu", { name: "Projects" })).toBeNull();
    });

    fireEvent.click(trigger);
    expect(await screen.findByPlaceholderText("Find project...")).toHaveValue("");
    expect(screen.getByRole("menuitem", { name: /newsite\.dev/ })).toBeInTheDocument();
  });

  it("keeps an unbordered 30px alignment slot for the create-project icon", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch project" }));
    const createItem = await screen.findByRole("menuitem", { name: "Create project" });
    const iconSlot = createItem.querySelector("svg")?.parentElement;

    expect(iconSlot).toHaveClass("h-[30px]", "w-[30px]", "text-fg-muted");
    expect(iconSlot).not.toHaveClass("border", "border-dashed", "border-border");
  });

  it("runs the create-project divider edge to edge while retaining vertical spacing", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch project" }));
    const divider = await screen.findByRole("separator");

    expect(divider).toHaveStyle({
      marginBottom: "4px",
      marginLeft: "-6px",
      marginRight: "-6px",
      marginTop: "4px",
    });
  });

  it("opens the project menu from a square icon trigger on the compact rail", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        collapsed
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    expect(trigger).toHaveClass("size-9", "p-0", "justify-center");
    expect(trigger).not.toHaveClass("w-full", "h-11");
    fireEvent.click(trigger);
    expect(await screen.findByRole("menu", { name: "Projects" })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: new RegExp(mockWorkspaces[1].name) }),
    ).toHaveAttribute("href", `/app/${mockWorkspaces[1].publicId}/dashboard`);
  });

  it("keeps the expanded trigger at the collapsed square height", () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        compact
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    expect(trigger).toHaveClass("h-9", "w-full");
    expect(trigger).not.toHaveClass("h-11");
  });

  it("uses the sunken hover surface on the expanded sidebar trigger", () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });

    expect(trigger).toHaveClass("hover:bg-bg-sunken");
    expect(trigger).not.toHaveClass("hover:bg-nav-active");
  });

  it("reserves the full available sidebar width when expanded", () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });

    expect(trigger.closest("[data-tooltip]")).toHaveClass("w-full");
  });

  it("suppresses the expanded trigger tooltip", () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Switch project" }).closest("[data-tooltip]"),
    ).toHaveAttribute("data-tooltip", "");
  });

  it("keeps the trigger transparent in the default ghost variant and boxed on request", () => {
    const { rerender } = render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    expect(screen.getByRole("button", { name: "Switch project" }).className).toContain(
      "border-transparent",
    );

    rerender(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        variant="boxed"
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    expect(trigger.className).toContain("border-border-control");
    expect(trigger.className).toContain("bg-bg-elev");
  });

  it("uses a compact 20px workspace favicon in the sidebar trigger without darkening on hover", () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        collapsed
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    const tile = trigger.querySelector("[aria-hidden]");

    expect(trigger).toHaveClass("hover:bg-bg-sunken");
    expect(tile).toHaveClass("bg-white", "h-5", "w-5");
    expect(tile).not.toHaveClass("group-hover:bg-bg-sunken");
  });

  it("aligns a compact header favicon to the navigation icon axis", () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        compact
        workspaces={mockWorkspaces}
      />,
    );

    expect(screen.getByRole("button", { name: "Switch project" })).toHaveClass("px-[5px]");
  });

  it("shows the workspace tile in the trigger without encoding selection", () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    const tile = trigger.querySelector("[aria-hidden]");
    expect(tile?.textContent).toBe("a");
    expect(tile?.className).not.toContain("accent");
  });

  it("shows an opaque paper instantly and lets Escape only close the menu", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Switch project" }));
    const menu = await screen.findByRole("menu", { name: "Projects" });
    expect(menu.style.backgroundColor).toBe("var(--bg-elev)");
    expect(menu.style.border).toBe("1px solid var(--border-control)");
    expect(menu.style.boxShadow).toBe("none");
    expect(menu).toHaveInlineStyle({ maxWidth: "calc(100vw - 16px)" });
    expect(menu.style.width).toBe("320px");
    expect(menu).toHaveAttribute("data-instant", "true");

    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("menu", { name: "Projects" })).toBeNull();
    });

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Projects" })).toBeNull();
  });

  it("closes on a second trigger click instead of reopening", async () => {
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    fireEvent.click(trigger);
    await screen.findByRole("menu", { name: "Projects" });
    fireEvent.click(trigger);
    await waitFor(() => {
      expect(screen.queryByRole("menu", { name: "Projects" })).toBeNull();
    });
  });

  it("highlights All projects when viewing /app/projects instead of a single project", async () => {
    setNavigationState({ pathname: "/app/projects" });
    render(
      <WorkspaceSwitcher
        activeProjectId={mockWorkspaces[0].id}
        canCreateWorkspace
        workspaces={mockWorkspaces}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    expect(trigger).toHaveTextContent("All projects");
    expect(trigger.querySelector("[data-testid='workspace-tile-favicon']")).toBeNull();

    fireEvent.click(trigger);
    await screen.findByRole("menu", { name: "Projects" });

    expect(screen.getByRole("menuitem", { name: "All projects" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(
      screen.getByRole("menuitem", { name: new RegExp(mockWorkspaces[0].name) }),
    ).not.toHaveAttribute("aria-current", "true");
  });
});
