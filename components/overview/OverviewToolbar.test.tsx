import { ProjectWriteModeProvider } from "@/components/shell/ProjectWriteModeProvider";
import { setNavigationState } from "@/tests/next-navigation";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { OverviewToolbar } from "./OverviewToolbar";
import { ProjectDashboardMessages } from "./ProjectDashboardMessages";
import type { OverviewView } from "./types";

function renderToolbar(props: ComponentProps<typeof OverviewToolbar>) {
  return render(
    <ProjectDashboardMessages>
      <OverviewToolbar {...props} />
    </ProjectDashboardMessages>,
  );
}

beforeEach(() => {
  setNavigationState({ pathname: "/app/prj_1/dashboard" });
});

const selected = {
  availableTags: [],
  deviceValue: "all",
  marketOptions: [
    { label: "Spain", secondary: "Spanish", value: "loc_es_es" },
    { label: "Belgium", secondary: "Dutch", value: "loc_be_nl" },
  ],
  marketValues: [],
  rangeValue: "28d",
  tagValue: null,
} satisfies OverviewView["toolbar"];

describe("OverviewToolbar", () => {
  it("keeps read filters but hides keyword creation for a viewer", () => {
    renderToolbar({ canCreateKeyword: false, initialSelected: selected, projectRef: "prj_1" });
    expect(screen.queryByRole("link", { name: /Add keyword/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Date range" })).toHaveTextContent("Last 28 days");
  });

  it("lets editors reach the Create tag link by keyboard in the loaded empty menu", async () => {
    renderToolbar({ initialSelected: selected, projectRef: "prj_1" });
    const user = userEvent.setup();
    screen.getByRole("button", { name: "Tag" }).focus();
    await user.keyboard("{Enter}");

    const allTags = await screen.findByRole("menuitem", { name: "All tags" });
    expect(allTags).toHaveAttribute("data-current", "true");
    await user.keyboard("{ArrowDown}");
    const action = screen.getByRole("menuitem", { name: "Create tag" });
    expect(action.tagName).toBe("A");
    expect(action).toHaveAttribute("href", "/app/prj_1/settings/tags?add=1");
    expect(action).toHaveFocus();
  });

  it.each([
    { scenario: "viewers", props: { canCreateKeyword: false, initialSelected: selected } },
    { scenario: "unloaded data", props: {} },
    {
      scenario: "existing tags",
      props: { initialSelected: { ...selected, availableTags: ["Docs"] } },
    },
  ])("omits the create action for $scenario", async ({ props }) => {
    renderToolbar({ ...props, projectRef: "prj_1" });
    await userEvent.click(screen.getByRole("button", { name: "Tag" }));
    expect(await screen.findByRole("menuitem", { name: "All tags" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Create tag" })).not.toBeInTheDocument();
  });

  it("omits the create action in a read-only project", async () => {
    render(
      <ProjectDashboardMessages>
        <ProjectWriteModeProvider projectRef="prj_1" writeMode="migration_hold">
          <OverviewToolbar initialSelected={selected} projectRef="prj_1" />
        </ProjectWriteModeProvider>
      </ProjectDashboardMessages>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Tag" }));
    expect(await screen.findByRole("menuitem", { name: "All tags" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Create tag" })).not.toBeInTheDocument();
  });
  it("uses the compact 37px primary action", () => {
    renderToolbar({ initialSelected: selected, projectRef: "prj_1" });

    const action = screen.getByRole("link", { name: /Add keyword/ });
    expect(action).toHaveAttribute("href", "/app/prj_1/rank-tracker?add=1");
    expect(action).toHaveStyle({ height: "37px", minHeight: "37px" });
  });

  it("keeps only period and tag filters in the toolbar", () => {
    renderToolbar({ initialSelected: selected, projectRef: "prj_1" });

    const filters = [
      screen.getByRole("button", { name: "Date range" }),
      screen.getByRole("button", { name: "Tag" }),
    ];

    for (const filter of filters) {
      expect(filter).toHaveClass("overview-toolbar-filter");
    }
    expect(screen.queryByRole("button", { name: "All devices" })).not.toBeInTheDocument();
  });

  it("keeps a selected tag in the same neutral filter variant", () => {
    renderToolbar({
      initialSelected: {
        ...selected,
        availableTags: ["Docs"],
        tagValue: "Docs",
      },
      projectRef: "prj_1",
    });

    expect(screen.getByRole("button", { name: "Tag" })).toHaveTextContent("Docs");
  });

  it("leaves market selection to the top header", () => {
    renderToolbar({ initialSelected: selected, projectRef: "prj_1" });
    expect(screen.queryByRole("button", { name: "Markets" })).not.toBeInTheDocument();
  });

  it("never renders the refresh chip for any schedule mix", () => {
    renderToolbar({ initialSelected: selected, projectRef: "prj_1" });

    expect(screen.queryByText(/Refresh:/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Refresh cadence/)).not.toBeInTheDocument();
  });
});
