import { renderWithExperimentalSettingsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExperimentalModulesForm } from "./ExperimentalModulesForm";

describe("ExperimentalModulesForm", () => {
  it("shows an empty state when no experimental modules are registered", () => {
    render(
      <ExperimentalModulesForm
        canEdit
        enabledExperimentalModules={[]}
        projectId="prj_abcdefghijklmnopqrstuvwx"
        updateExperimentalModules={vi.fn()}
      />,
    );

    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(
      screen.getByText(/no experimental modules are available right now/i),
    ).toBeInTheDocument();
  });
});
