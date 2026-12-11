import { renderWithSharedMessages } from "@/i18n/test-support/render-with-feature-messages";
import { beginDashboardDraft } from "@/lib/dashboard-layout/draft";
import { presetDashboardLayout } from "@/lib/dashboard-layout/layout";
import { dashboardFixtureTranslate, organicAccess } from "@/lib/dashboard-layout/test-fixtures";
import { screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DashboardLayoutEditor } from "./DashboardLayoutEditor";

vi.mock(import("@/lib/dashboard-layout/registry"), async (importOriginal) => {
  const registry = await importOriginal();
  return {
    ...registry,
    dashboardWidget(id) {
      const definition = registry.dashboardWidget(id);
      return id === "position_trend" ? { ...definition, spans: ["standard"] } : definition;
    },
  };
});

function heightClasses(control: Element) {
  return [...control.classList].filter((token) => /^(sm:|max-sm:)?(h|min-h)-/.test(token));
}

it("uses the dialog control size for every widget row", () => {
  renderWithSharedMessages(
    <DashboardLayoutEditor
      embedded
      state={beginDashboardDraft(presetDashboardLayout(), 7)}
      access={organicAccess}
      translate={dashboardFixtureTranslate}
      onChange={vi.fn()}
      layoutForPreset={presetDashboardLayout}
      templateForPreset={presetDashboardLayout}
      onSave={vi.fn()}
      onCancel={vi.fn()}
      canSavePersonalLayout
      onClosedFocusReturn={vi.fn()}
    />,
  );

  const list = screen.getByRole("list");
  const adjustable = within(list).getByRole("button", { name: "Width of Organic metrics" });
  const fixed = within(list).getByRole("button", { name: "Width of Position history (Standard)" });
  expect(adjustable).toBeEnabled();
  expect(fixed).toBeDisabled();
  expect(fixed).toHaveTextContent("Standard");
  expect(fixed.className).toBe(adjustable.className);

  // The preset trigger supplies the shared toolbar height, including its min-height token.
  const toolbarHeight = heightClasses(screen.getByRole("button", { name: "Dashboard preset" }));
  for (const row of within(list).getAllByRole("listitem")) {
    const buttons = row.querySelectorAll('button[data-slot="button"]');
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button).toHaveAttribute("data-size", "sm");
      expect(heightClasses(button)).toEqual([]);
    }

    const width = within(row).getByRole("button", { name: /^Width of / });
    expect(heightClasses(width)).toEqual(toolbarHeight);

    const toggle = within(row).getByRole<HTMLInputElement>("switch");
    expect(heightClasses(toggle)).toEqual([]);
    for (const label of toggle.labels ?? []) {
      expect(heightClasses(label)).toEqual([]);
    }
  }
});
