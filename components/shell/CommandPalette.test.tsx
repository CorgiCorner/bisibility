import { renderWithShellMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { setNavigationState } from "@/tests/next-navigation";
import { ChatCircleDotsIcon } from "@phosphor-icons/react/dist/csr/ChatCircleDots";
import { CursorIcon } from "@phosphor-icons/react/dist/csr/Cursor";
import { fireEvent, render as renderIcon, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { CommandPaletteProvider, CommandPaletteTrigger, useCommandPalette } from "./CommandPalette";
import { type RegisteredCommand, useRegisterCommands } from "./command-registry";

const mocks = vi.hoisted(() => ({
  commandGroups: vi.fn(),
  run: vi.fn(async () => undefined),
  search: vi.fn(),
  setMode: vi.fn(),
}));

type MockItem = { label: string; hint?: string; icon?: unknown; id?: string; run?: () => void };
type MockGroup = { items: MockItem[]; title: string };

vi.mock("@/lib/theme/browser-theme", () => ({ applyTheme: mocks.setMode }));
vi.mock("@/components/ui/Tooltip", () => ({
  Tooltip: ({ children, content }: { children: ReactNode; content: string }) => (
    <span data-tooltip={content}>{children}</span>
  ),
}));
vi.mock("./use-keyword-search", () => ({
  useKeywordSearch: (_projectId: string, enabled = true) => ({
    keywordHits: [],
    search: (value: string) => {
      if (enabled) mocks.search(value);
    },
  }),
}));
vi.mock("./command-palette-groups", () => ({
  // Records the arguments so the props the provider threads through stay asserted, then
  // returns the same fixed group every render assertion below is written against.
  commandGroups: (...args: unknown[]) => {
    mocks.commandGroups(...args);
    return [
      {
        items: [
          {
            hint: "Open",
            icon: () => <span>icon</span>,
            label: "Open overview",
            run: mocks.run,
          },
        ],
        title: "Navigation",
      },
    ];
  },
  filterGroups: (groups: MockGroup[], query: string) => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return groups;
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => item.label.toLowerCase().includes(normalized)),
      }))
      .filter((group) => group.items.length > 0);
  },
}));

function Controls() {
  const palette = useCommandPalette();
  return (
    <>
      <CommandPaletteTrigger />
      <button onClick={palette.togglePalette} type="button">
        Toggle
      </button>
      <button onClick={palette.closePalette} type="button">
        Close context
      </button>
    </>
  );
}

function RegistrationMarker({ commands }: { commands: RegisteredCommand[] }) {
  const ref = useRegisterCommands(commands);
  return <span ref={ref} hidden aria-hidden data-testid="marker" />;
}

describe("CommandPalette", () => {
  it("opens from the trigger, searches, runs an item, and closes", async () => {
    render(
      <CommandPaletteProvider projectId="project_1" projectRef="prj_1">
        <Controls />
      </CommandPaletteProvider>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Search" });
    expect(trigger).toHaveClass(
      "h-8",
      "w-8",
      "place-items-center",
      "border",
      "border-border-control",
      "bg-bg-elev",
      "hover:bg-bg-sunken",
    );
    expect(trigger.parentElement).toHaveAttribute("data-tooltip", "Search (⌘K)");
    expect(screen.queryByText("Search…")).not.toBeInTheDocument();
    expect(screen.queryByText("⌘K")).not.toBeInTheDocument();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search keywords/);
    expect(searchInput).toHaveClass("focus-visible:outline-none");
    expect(searchInput.parentElement).toHaveClass("focus-within:border-accent");

    fireEvent.change(searchInput, { target: { value: "open" } });
    expect(mocks.search).toHaveBeenCalledWith("open");
    fireEvent.click(screen.getByRole("button", { name: /Open overview/ }));
    expect(mocks.run).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders the header variant as a borderless 36px utility control", () => {
    render(
      <CommandPaletteProvider projectId="project_1" projectRef="prj_1">
        <CommandPaletteTrigger variant="header" />
      </CommandPaletteProvider>,
    );

    const trigger = screen.getByRole("button", { name: "Search" });
    expect(trigger).toHaveClass(
      "h-9",
      "w-9",
      "text-fg-muted",
      "hover:bg-bg-sunken",
      "hover:text-fg",
      "focus-visible:outline-accent-solid",
    );
    expect(trigger).not.toHaveClass("border", "border-border-control", "bg-bg-elev");
  });

  it("renders empty results and closes via Escape and backdrop", () => {
    render(
      <CommandPaletteProvider defaultOpen projectId="project_1" projectRef="prj_1">
        <Controls />
      </CommandPaletteProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText(/Search keywords/), {
      target: { value: "missing" },
    });
    expect(screen.getByText("No matches")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
    const backdrop = document.querySelector('[aria-label="Close command palette"]');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop as HTMLButtonElement);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("supports context toggle and close controls", () => {
    render(
      <CommandPaletteProvider projectId="project_1" projectRef="prj_1">
        <Controls />
      </CommandPaletteProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close context" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not show On this page without registrations", () => {
    render(
      <CommandPaletteProvider defaultOpen projectId="project_1" projectRef="prj_1">
        <Controls />
      </CommandPaletteProvider>,
    );
    expect(screen.queryByText(/on this page/i)).not.toBeInTheDocument();
  });

  it("shows On this page first with hints, filters by label, and closes before running", () => {
    const runAdd = vi.fn();
    const runExport = vi.fn();
    const commands: RegisteredCommand[] = [
      {
        id: "rt-add",
        label: "Add keyword",
        scope: "rank-tracker",
        hint: "New keyword",
        run: runAdd,
      },
      {
        id: "rt-export",
        label: "Export keywords",
        scope: "rank-tracker",
        hint: "Download file",
        run: runExport,
      },
    ];

    render(
      <CommandPaletteProvider defaultOpen projectId="project_1" projectRef="prj_1">
        <Controls />
        <RegistrationMarker commands={commands} />
      </CommandPaletteProvider>,
    );

    const headings = screen.getAllByText(/on this page|navigation/i);
    expect(headings[0].textContent).toMatch(/on this page/i);
    expect(screen.getByText("Add keyword")).toBeInTheDocument();
    expect(screen.getByText("New keyword")).toBeInTheDocument();
    expect(screen.getByText("Export keywords")).toBeInTheDocument();
    expect(screen.getByText("Download file")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Add keyword/ }));
    expect(runAdd).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("uses the assistant trigger icon for Ask assistant and keeps the other contextual icon", () => {
    const ask = vi.fn();
    render(
      <CommandPaletteProvider defaultOpen projectId="project_1" projectRef="prj_1">
        <RegistrationMarker
          commands={[
            { id: "ask-assistant", label: "Ask assistant", scope: "assistant", hint: "", run: ask },
          ]}
        />
        <RegistrationMarker
          commands={[
            { id: "rt-add", label: "Add keyword", scope: "rank-tracker", hint: "", run: vi.fn() },
          ]}
        />
      </CommandPaletteProvider>,
    );
    const icons = renderIcon(
      <>
        <ChatCircleDotsIcon weight="regular" />
        <CursorIcon weight="regular" />
      </>,
    );
    const [chat, cursor] = icons.container.querySelectorAll("svg");
    const assistant = screen.getByRole("button", { name: "Ask assistant" });
    expect(assistant.querySelector("svg")?.innerHTML).toBe(chat.innerHTML);
    expect(
      screen.getByRole("button", { name: "Add keyword" }).querySelector("svg")?.innerHTML,
    ).toBe(cursor.innerHTML);
    fireEvent.click(assistant);
    expect(ask).toHaveBeenCalledOnce();
  });

  it("runs duplicate-label commands independently by stable id", () => {
    const runA = vi.fn();
    const runB = vi.fn();
    const commands: RegisteredCommand[] = [
      { id: "dup-a", label: "Duplicate", scope: "page", hint: "Hint A", run: runA },
      { id: "dup-b", label: "Duplicate", scope: "page", hint: "Hint B", run: runB },
    ];

    render(
      <CommandPaletteProvider defaultOpen projectId="project_1" projectRef="prj_1">
        <Controls />
        <RegistrationMarker commands={commands} />
      </CommandPaletteProvider>,
    );

    const buttons = screen.getAllByRole("button", { name: /Duplicate/ });
    expect(buttons).toHaveLength(2);
    expect(screen.getByText("Hint A")).toBeInTheDocument();
    expect(screen.getByText("Hint B")).toBeInTheDocument();

    fireEvent.click(buttons[0]);
    expect(runA).toHaveBeenCalledOnce();
    expect(runB).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    const reopened = screen.getAllByRole("button", { name: /Duplicate/ });
    expect(reopened).toHaveLength(2);
    fireEvent.click(reopened[1]);
    expect(runB).toHaveBeenCalledOnce();
    expect(runA).toHaveBeenCalledOnce();
  });

  it("filters registered commands by contextual label", () => {
    const commands: RegisteredCommand[] = [
      {
        id: "rt-add",
        label: "Add keyword",
        scope: "rank-tracker",
        hint: "New keyword",
        run: vi.fn(),
      },
      {
        id: "rt-export",
        label: "Export keywords",
        scope: "rank-tracker",
        hint: "Download file",
        run: vi.fn(),
      },
    ];

    render(
      <CommandPaletteProvider defaultOpen projectId="project_1" projectRef="prj_1">
        <Controls />
        <RegistrationMarker commands={commands} />
      </CommandPaletteProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Search keywords/), {
      target: { value: "export" },
    });

    expect(screen.queryByText("Add keyword")).not.toBeInTheDocument();
    expect(screen.getByText("Export keywords")).toBeInTheDocument();
  });

  it("hands the project's markets to the command groups", () => {
    const markets = [{ label: "Malaga core", ref: "pmkt_malagacore000000000000" }];
    setNavigationState({ pathname: "/app/prj_1/m/pmkt_current/rank-tracker" });

    render(
      <CommandPaletteProvider
        defaultOpen
        markets={markets}
        projectId="project_1"
        projectRef="prj_1"
      >
        <Controls />
      </CommandPaletteProvider>,
    );

    expect(mocks.commandGroups).toHaveBeenCalledWith(
      "prj_1",
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({
        groups: expect.objectContaining({ markets: "Markets", navigate: "Navigate" }),
        marketNavigation: expect.any(Function),
      }),
      [],
      markets,
      { marketSegments: ["m", "pmkt_current"] },
      [],
    );
  });

  it("uses project placeholder and skips keyword search in allProjects mode", () => {
    mocks.search.mockClear();
    const workspaces = [{ domain: "acme.dev", name: "Acme", publicId: "prj_acme" }];
    render(
      <CommandPaletteProvider
        allProjects
        defaultOpen
        projectId="project_1"
        projectRef="prj_1"
        workspaces={workspaces}
      >
        <Controls />
      </CommandPaletteProvider>,
    );

    const input = screen.getByPlaceholderText("Search projects and actions...");
    fireEvent.change(input, { target: { value: "acme" } });
    expect(mocks.search).not.toHaveBeenCalled();
    expect(mocks.commandGroups).toHaveBeenCalledWith(
      "prj_1",
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({
        actionItems: expect.objectContaining({ newProject: "New project" }),
        groups: expect.objectContaining({ projects: "Projects" }),
      }),
      [],
      [],
      undefined,
      [],
      { allProjects: true, projects: workspaces },
    );
  });
});
