import { ProjectWriteModeProvider } from "@/components/shell/ProjectWriteModeProvider";
import {
  projectRankTrackerFeatureTestMessages,
  renderWithProjectRankTrackerMessages as render,
  renderWithFeatureMessages,
} from "@/i18n/test-support/render-with-feature-messages";
import { appPath } from "@/lib/routing/app-path";
import { makeCostContext } from "@/tests/factories/cost-context";
import { projectMarketsFixture } from "@/tests/factories/project-markets";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SavedKeywordsTable } from "./SavedKeywordsTable";
import { SavedKeywordsTableRows } from "./SavedKeywordsTableRows";

const mocks = vi.hoisted(() => ({ addKeywordsMatrix: vi.fn() }));
vi.mock("@/lib/actions/keyword", () => ({ addKeywordsMatrix: mocks.addKeywordsMatrix }));

const fetchMock = vi.fn(async () => ({ json: async () => ({ data: [] }), ok: true }));
vi.stubGlobal("fetch", fetchMock);

const costContext = makeCostContext({
  projectName: "Acme",
});

const rows: ComponentProps<typeof SavedKeywordsTable>["rows"] = [
  {
    countryCode: "US",
    cpc: 1.12,
    difficulty: 31,
    intent: "transactional",
    languageCode: "en",
    location: "US",
    publicId: "skw_1",
    savedAt: "2026-07-22T12:00:00.000Z",
    sourceSeed: "standing desk",
    text: "standing desk mat",
    trend: [{ month: 7, searchVolume: 12_100, year: 2026 }],
    variantCount: 0,
    volume: 12_100,
  },
  {
    countryCode: "US",
    cpc: 1.38,
    difficulty: 29,
    intent: "commercial",
    languageCode: "en",
    location: "US",
    publicId: "skw_2",
    savedAt: "2026-07-22T12:00:00.000Z",
    sourceSeed: "standing desk",
    text: "small standing desk",
    trend: [{ month: 7, searchVolume: 8_100, year: 2026 }],
    variantCount: 0,
    volume: 8_100,
  },
  {
    countryCode: "US",
    cpc: 0.51,
    difficulty: 24,
    intent: "informational",
    languageCode: "en",
    location: "US",
    publicId: "skw_3",
    savedAt: "2026-07-22T12:00:00.000Z",
    sourceSeed: "standing desk",
    text: "standing desk benefits",
    trend: [{ month: 7, searchVolume: 6_600, year: 2026 }],
    variantCount: 2,
    volume: 6_600,
  },
];

function renderTable(overrides: Partial<ComponentProps<typeof SavedKeywordsTable>> = {}) {
  const addKeywordsAction = vi.fn(async () => ({
    created: 3,
    keywords: rows.map((row, index) => ({ publicId: `kw_${index}`, text: row.text })),
  }));
  const onCountChange = vi.fn();
  const removeSavedKeywordsAction = vi.fn(async () => ({ removedCount: 1 }));
  function table(next: Partial<ComponentProps<typeof SavedKeywordsTable>> = {}) {
    return (
      <SavedKeywordsTable
        addKeywordsAction={addKeywordsAction}
        canCreateKeyword
        canDeleteKeyword
        costContext={costContext}
        defaultDevice="desktop"
        onCountChange={onCountChange}
        projectId="prj_1"
        removeSavedKeywordsAction={removeSavedKeywordsAction}
        rows={rows}
        total={rows.length}
        {...overrides}
        {...next}
      />
    );
  }
  const view = render(table());
  return { addKeywordsAction, onCountChange, removeSavedKeywordsAction, view, table };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.addKeywordsMatrix.mockResolvedValue({
    created: 3,
    keywords: rows.map((row, index) => ({ id: `kw_${index}`, text: row.text })),
  });
});

afterEach(() => {
  vi.useRealTimers();
  fetchMock.mockClear();
});

describe("SavedKeywordsTable", () => {
  it("keeps keyword research metrics together before saved metadata and actions", () => {
    renderTable();
    expect(
      screen
        .getAllByRole("columnheader")
        .map((header) => header.dataset.columnId)
        .filter((id) => id && id !== "selection"),
    ).toEqual([
      "keyword",
      "volume",
      "trend",
      "difficulty",
      "cpc",
      "intent",
      "source",
      "savedAt",
      "actions",
    ]);
  });

  it("shows new saved rows on refresh while keeping an already removed row hidden", async () => {
    const { view, table } = renderTable();
    fireEvent.click(screen.getByRole("button", { name: "Actions for standing desk mat" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove from saved" }));
    await waitFor(() => expect(screen.queryByText("standing desk mat")).not.toBeInTheDocument());

    const newRow = {
      ...rows[0],
      publicId: "svkw_new",
      sourceSeed: null,
      text: "new idea",
      trend: [],
      volume: null,
    };
    view.rerender(table({ rows: [...rows, newRow], total: rows.length + 1 }));
    const row = screen.getByRole("row", { name: /new idea/ });
    expect(within(row).getByText("new idea")).toBeInTheDocument();
    expect(within(row).getByText("US")).toBeInTheDocument();
    expect(within(row).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText("standing desk mat")).not.toBeInTheDocument();
  });

  it("sorts the entire filtered collection before paging and retains sorting between pages", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      ...rows[0],
      publicId: `skw_${i}`,
      text: `term ${String(i).padStart(2, "0")}`,
      volume: i === 11 ? null : i,
    }));
    renderTable({ rows: many, total: many.length });
    const table = screen.getByRole("table", { name: "Saved keywords" });
    expect(within(table).getByText("term 10")).toBeInTheDocument();
    expect(within(table).queryByText("term 00")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sort Volume ascending" }));
    expect(within(table).getByText("term 00")).toBeInTheDocument();
    expect(within(table).queryByText("term 10")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(within(table).getByText("term 10")).toBeInTheDocument();
    expect(within(table).getByText("term 11")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Volume/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    fireEvent.click(screen.getByRole("button", { name: "Sort Keyword ascending" }));
    expect(within(table).getByText("term 00")).toBeInTheDocument();
    expect(within(table).queryByText("term 10")).not.toBeInTheDocument();
  });

  it("disables saved mutations with an explanation in a read-only project", () => {
    const remove = vi.fn();
    const add = vi.fn();
    render(
      <ProjectWriteModeProvider
        projectRef="prj_1"
        writeMode="migration_hold"
        reasons={{ migrated: "Moved", migration_hold: "Project is read only during migration." }}
      >
        <SavedKeywordsTable
          addKeywordsAction={add}
          canCreateKeyword
          canDeleteKeyword
          costContext={costContext}
          defaultDevice="desktop"
          projectId="prj_1"
          removeSavedKeywordsAction={remove}
          rows={rows}
          total={rows.length}
        />
      </ProjectWriteModeProvider>,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: `Select ${rows[0].text}` }));
    for (const name of ["Track 1", "Remove"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).toHaveAccessibleDescription("Project is read only during migration.");
      fireEvent.click(button);
    }
    expect(remove).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it("uses the DataTable header checkbox for the visible saved-keyword page", () => {
    renderTable();

    expect(screen.getByRole("table", { name: "Saved keywords" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select visible rows" }));

    expect(
      within(screen.getByRole("toolbar", { name: "Actions for selected keywords" })).getByText(
        "3 selected",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select visible rows" })).toBeChecked();
  });

  it("uses the shared table footer with the snapshot note", () => {
    renderTable();

    const footer = within(screen.getByTestId("data-table-footer"));
    expect(footer.getByText(/Metrics are a snapshot from the research run/)).toBeInTheDocument();
    expect(footer.getByRole("button", { name: "Next page" })).toBeInTheDocument();
  });

  it("shows one shared no-match state for an unmatched search", () => {
    renderTable();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "no such keyword" } });
    expect(document.querySelectorAll("[data-empty-state]")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "No saved keywords match" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("marks a selected row with the shared tonal surface and no accent stripe", () => {
    renderTable();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select standing desk mat" }));

    const selectedRow = screen.getByRole("row", { name: /standing desk mat/i });
    expect(selectedRow).toHaveAttribute("data-selected", "true");
    expect(selectedRow.style.backgroundColor).toBe("var(--nav-active)");
    expect(selectedRow.className).not.toContain("--accent");
  });

  it("selects rows into the priced bulk bar and tracks through the prefilled drawer", async () => {
    const { onCountChange } = renderTable({ projectMarkets: projectMarketsFixture });
    for (const row of rows) {
      fireEvent.click(screen.getByRole("checkbox", { name: `Select ${row.text}` }));
    }

    expect(
      within(screen.getByRole("toolbar", { name: "Actions for selected keywords" })).getByText(
        "3 selected",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("tracking all 3 adds $0.90/mo at daily checks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Research" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Track 3" }));

    expect(screen.getByRole("textbox", { name: "Keywords" })).toHaveValue(
      rows.map((row) => row.text).join("\n"),
    );
    expect(screen.getByRole("button", { name: "Markets" })).toHaveTextContent(
      "United States / English",
    );
    fireEvent.click(screen.getByRole("button", { name: "Add keywords" }));

    await waitFor(() =>
      expect(mocks.addKeywordsMatrix).toHaveBeenCalledWith(
        expect.objectContaining({
          consumeSavedIds: ["skw_1", "skw_2", "skw_3"],
          devices: ["desktop"],
          keywords: rows.map((row) => row.text),
          locations: [{ locationKey: "US" }],
          projectId: "prj_1",
        }),
      ),
    );
    await waitFor(() => expect(onCountChange).toHaveBeenLastCalledWith(0));
    expect(screen.queryByText("standing desk mat")).not.toBeInTheDocument();
  });

  it("prices the bulk bar in quota operations, never plan dollars, for a quota provider", () => {
    renderTable({
      costContext: makeCostContext({
        costPerCheckCents: null,
        projectName: "Acme",
        providerId: "serpapi",
      }),
    });
    for (const row of rows) {
      fireEvent.click(screen.getByRole("checkbox", { name: `Select ${row.text}` }));
    }

    expect(
      screen.getByText("tracking all 3 adds 900 operations/mo at daily checks"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Track 3" })).toBeInTheDocument();
    expect(screen.queryByText("~900 operations/mo")).not.toBeInTheDocument();
    expect(
      screen.getByRole("toolbar", { name: "Actions for selected keywords" }).textContent,
    ).not.toMatch(/\$/);
  });

  it("promotes mixed saved pairs through the registry selector and consumes only selected pairs", async () => {
    const pairRows = [
      rows[0],
      {
        ...rows[1],
        countryCode: "ES",
        languageCode: "en",
        location: "ES@en",
        publicId: "skw_es_en",
        text: "standing desk Spain English",
      },
    ];
    const projectMarkets = {
      ...projectMarketsFixture,
      markets: [
        ...projectMarketsFixture.markets,
        {
          canonicalKey: "ES@en",
          countryCode: "ES",
          displayName: "Spain",
          id: "pmkt_fixture_es_en",
          languageCode: "en",
          languageLabel: "English",
          monthlyCostCents: 120,
          researchAvailable: false,
          status: "active" as const,
        },
      ],
    };
    const { onCountChange } = renderTable({
      projectMarkets,
      rows: pairRows,
      total: pairRows.length,
    });

    for (const row of pairRows) {
      fireEvent.click(screen.getByRole("checkbox", { name: `Select ${row.text}` }));
    }

    fireEvent.click(screen.getByRole("button", { name: "Track 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Markets" }));
    const us = screen.getByRole("menuitemcheckbox", { name: /United States \/ English/ });
    const es = screen.getByRole("menuitemcheckbox", { name: /Spain \/ English/ });
    expect(us).toHaveAttribute("aria-checked", "true");
    expect(es).toHaveAttribute("aria-checked", "true");

    fireEvent.click(us);
    await userEvent.keyboard("{Escape}");
    fireEvent.click(screen.getByRole("button", { name: "Add keywords" }));

    await waitFor(() =>
      expect(mocks.addKeywordsMatrix).toHaveBeenCalledWith(
        expect.objectContaining({
          consumeSavedIds: ["skw_1", "skw_es_en"],
          locations: [{ locationKey: "ES@en" }],
        }),
      ),
    );
    await waitFor(() => expect(onCountChange).toHaveBeenLastCalledWith(1));
    expect(screen.getByText("standing desk mat")).toBeInTheDocument();
    expect(screen.queryByText("standing desk Spain English")).not.toBeInTheDocument();
  });

  it("removes a saved row from the row menu", async () => {
    const { onCountChange, removeSavedKeywordsAction } = renderTable();

    fireEvent.click(screen.getByRole("button", { name: "Actions for standing desk mat" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove from saved" }));

    await waitFor(() =>
      expect(removeSavedKeywordsAction).toHaveBeenCalledWith({
        projectId: "prj_1",
        publicIds: ["skw_1"],
      }),
    );
    expect(screen.queryByText("standing desk mat")).not.toBeInTheDocument();
    expect(onCountChange).toHaveBeenLastCalledWith(2);
  });

  it("marks snapshots older than 30 days amber with a clock", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-24T12:00:00.000Z"));
    renderTable({
      rows: [
        {
          ...rows[0],
          savedAt: "2026-06-23T11:59:59.000Z",
        },
        {
          ...rows[1],
          savedAt: "2026-06-24T12:00:00.000Z",
        },
      ],
      total: 2,
    });

    expect(screen.getByLabelText("Saved snapshot is getting stale")).toHaveClass(
      "text-yellow-text",
    );
    const freshRow = screen.getByRole("row", { name: /small standing desk/i });
    expect(within(freshRow).queryByLabelText("Saved snapshot is getting stale")).toBeNull();
  });

  it("renders saved ages through the localized table-column payload", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-24T12:00:00.000Z"));
    const messages = structuredClone(projectRankTrackerFeatureTestMessages);
    messages.projectRankTracker.keywordImport.management.saved.relative.daysAgo =
      "{count} dni temu";

    renderWithFeatureMessages(
      <SavedKeywordsTableRows
        canDelete
        canTrack
        onRemove={vi.fn()}
        onSelectionChange={vi.fn()}
        onToggle={vi.fn()}
        onTrack={vi.fn()}
        projectRef="prj_1"
        rows={[{ ...rows[0], id: "row_1", keyword: rows[0].text }]}
        selectedIds={new Set()}
      />,
      { locale: "pl", messages },
    );

    expect(screen.getByText("2 dni temu")).toBeInTheDocument();
    expect(screen.queryByText("2d ago")).toBeNull();
  });

  it("links source chips to a prefilled Research search without selecting the row", () => {
    renderTable();

    const source = screen.getAllByRole("link", { name: "standing desk / US" })[0];
    expect(source).toHaveAttribute(
      "href",
      `${appPath("prj_1", "keyword-research")}?seed=standing+desk&location=US`,
    );
    source.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(source);
    expect(screen.queryByText("1 selected")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("row", { name: /standing desk mat/i }));
    expect(
      within(screen.getByRole("toolbar", { name: "Actions for selected keywords" })).getByText(
        "1 selected",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Research" })).toHaveAttribute(
      "href",
      `${appPath("prj_1", "keyword-research")}?seed=standing+desk+mat&location=US`,
    );
  });
});
