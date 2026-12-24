import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { projectRankTrackerFeatureTestMessages as messages } from "@/i18n/test-support/render-with-feature-messages";
import { projectMarketsFixture } from "@/tests/factories/project-markets";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { SavedKeywordsWorkspace } from "./SavedKeywordsWorkspace";

vi.mock("./SavedKeywordsTable", () => ({
  SavedKeywordsTable: ({ onCountChange }: { onCountChange: (count: number) => void }) => (
    <button onClick={() => onCountChange(0)} type="button">
      Complete tracked promotion
    </button>
  ),
}));

describe("SavedKeywordsWorkspace", () => {
  function renderWorkspace(overrides: Partial<ComponentProps<typeof SavedKeywordsWorkspace>> = {}) {
    return render(
      <FeatureMessagesProvider locale="en" messages={messages} timeZone="UTC">
        <SavedKeywordsWorkspace
          addKeywordsAction={vi.fn()}
          canCreateKeyword
          canDeleteKeyword
          costContext={{} as never}
          defaultDevice="desktop"
          defaultMarket={{ displayName: "United States", locationKey: "US" }}
          initialSavedCount={3}
          projectId="prj_1"
          removeSavedKeywordsAction={vi.fn()}
          rows={[]}
          saveKeywordsAction={vi.fn()}
          trackedCount={12}
          {...overrides}
        />
      </FeatureMessagesProvider>,
    );
  }

  it("decrements the Saved count when the table consumes tracked rows", () => {
    renderWorkspace();
    expect(screen.getByRole("link", { name: "Saved 3" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Save keyword" })).toHaveAttribute(
      "data-variant",
      "primary",
    );
    fireEvent.click(screen.getByRole("button", { name: "Complete tracked promotion" }));
    expect(screen.getByRole("link", { name: "Saved 0" })).toBeInTheDocument();
  });

  it("saves a manually entered keyword without starting tracking", async () => {
    const addKeywordsAction = vi.fn();
    const saveKeywordsAction = vi.fn(async () => ({
      created: [{ keyword: "standing desk mat", publicId: "svkw_1" }],
      duplicateCount: 0,
      savedCount: 1,
    }));
    renderWorkspace({ addKeywordsAction, saveKeywordsAction });
    fireEvent.click(screen.getByRole("button", { name: "Save keyword" }));
    const dialog = await screen.findByRole("dialog", { name: "Save keyword" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Keyword" }), {
      target: { value: " standing desk mat " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save keyword" }));
    await waitFor(() =>
      expect(saveKeywordsAction).toHaveBeenCalledWith({
        projectId: "prj_1",
        rows: [{ keyword: "standing desk mat", location: "US" }],
      }),
    );
    expect(addKeywordsAction).not.toHaveBeenCalled();
  });

  it("keeps the keyword available for editing when it already exists in that market", async () => {
    const saveKeywordsAction = vi.fn(async () => ({
      created: [],
      duplicateCount: 1,
      savedCount: 0,
    }));
    renderWorkspace({ saveKeywordsAction });
    fireEvent.click(screen.getByRole("button", { name: "Save keyword" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Save keyword" }));
    const keyword = dialog.getByRole("textbox", { name: "Keyword" });
    fireEvent.change(keyword, { target: { value: "standing desk mat" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save keyword" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "This keyword is already saved or tracked in this market.",
    );
    expect(keyword).toHaveValue("standing desk mat");
  });

  it("uses a single market chosen from the project registry", async () => {
    const saveKeywordsAction = vi.fn(async () => ({
      created: [{ keyword: "desk mat", publicId: "svkw_1" }],
      duplicateCount: 0,
      savedCount: 1,
    }));
    renderWorkspace({
      projectMarkets: {
        ...projectMarketsFixture,
        markets: [
          ...projectMarketsFixture.markets,
          {
            ...projectMarketsFixture.markets[0],
            id: "pmkt_pl",
            canonicalKey: "PL@en",
            countryCode: "PL",
            displayName: "Poland",
            researchAvailable: false,
            status: "paused",
          },
        ],
      },
      saveKeywordsAction,
    });
    fireEvent.click(screen.getByRole("button", { name: "Save keyword" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Save keyword" }));
    fireEvent.click(dialog.getByRole("button", { name: "Market" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Poland \/ English/ }));
    expect(dialog.getByRole("button", { name: "Market" })).toHaveTextContent("Poland / English");
    fireEvent.change(dialog.getByRole("textbox", { name: "Keyword" }), {
      target: { value: "desk mat" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save keyword" }));
    await waitFor(() =>
      expect(saveKeywordsAction).toHaveBeenCalledWith({
        projectId: "prj_1",
        rows: [{ keyword: "desk mat", location: "PL@en" }],
      }),
    );
  });
});
