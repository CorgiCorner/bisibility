import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { emptySavedViewConfig, type KeywordSavedView } from "@/lib/keywords/saved-view-model";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SavedViewsControl } from "./SavedViewsControl";

const savedViews = [
  {
    canDelete: true,
    config: emptySavedViewConfig,
    createdAt: "2026-07-23T00:00:00.000Z",
    id: "viw_abcdefghijklmnopqrstuvwx",
    name: "Own view",
    surface: "keywords",
  },
  {
    canDelete: false,
    config: emptySavedViewConfig,
    createdAt: "2026-07-23T00:00:00.000Z",
    id: "viw_bbcdefghijklmnopqrstuvwx",
    name: "Other view",
    surface: "keywords",
  },
] satisfies KeywordSavedView[];

describe("SavedViewsControl", () => {
  it("shows delete affordances only for explicitly deletable views", async () => {
    render(
      <SavedViewsControl
        activeFiltersSummary="No filters"
        activeViewId={null}
        config={emptySavedViewConfig}
        deletableSavedViewIds={["viw_abcdefghijklmnopqrstuvwx"]}
        deleteSavedViewAction={vi.fn()}
        projectId="project-1"
        savedViews={savedViews}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View: All keywords" }));

    expect(await screen.findByRole("button", { name: "Delete Own view" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Delete Other view" })).not.toBeInTheDocument();
  });

  it("uses the toolbar select trigger, not a semibold Button", () => {
    render(
      <SavedViewsControl
        activeFiltersSummary="No filters"
        activeViewId={null}
        config={emptySavedViewConfig}
        deletableSavedViewIds={[]}
        projectId="project-1"
        savedViews={savedViews}
      />,
    );

    const trigger = screen.getByRole("button", { name: "View: All keywords" });
    expect(trigger).toHaveClass("font-normal", "text-fg", "min-h-[34px]");
    expect(trigger).not.toHaveAttribute("data-slot", "button");
    expect(trigger.querySelector(".truncate")).toHaveClass("text-fg");
  });

  it("pushes saved-view selections into browser history", async () => {
    render(
      <SavedViewsControl
        activeFiltersSummary="No filters"
        activeViewId={null}
        config={emptySavedViewConfig}
        deletableSavedViewIds={[]}
        projectId="prj_1"
        savedViews={savedViews}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "View: All keywords" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Own view/ }));
    expect(routerMock.push).toHaveBeenCalledWith(expect.stringContaining("view=viw_"));
    expect(routerMock.replace).not.toHaveBeenCalled();
  });
});
