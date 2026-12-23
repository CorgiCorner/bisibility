import { paymentQuote } from "@/components/action-payment/payment-test-fixture";
import { renderWithResearchMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { GroupedResearchRow } from "@/lib/keyword-research/grouping";
import { downloadTextFile } from "@/lib/ui/download";
import { stubElementSize } from "@/tests/element-size";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResearchResultsTable } from "./ResearchResultsTable";
import {
  researchResultsSelectedKeywords,
  researchResultsSelectionIds,
  researchResultsTableRows,
} from "./research-results-table-state";
import type { WeakSpotControls } from "./weak-spot-controls";
import { weakSpotStrengths } from "./weak-spots.test-fixtures";

vi.mock("@/lib/ui/download", () => ({ downloadTextFile: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

beforeEach(() => {
  stubElementSize({ height: 620 });
});

function row(
  keyword: string,
  options: { alreadySaved?: boolean; alreadyTracked?: boolean; searchVolume?: number } = {},
): GroupedResearchRow {
  const value = {
    alreadySaved: options.alreadySaved ?? false,
    alreadyTracked: options.alreadyTracked ?? false,
    competition: null,
    cpcCents: null,
    difficulty: 20,
    intent: "commercial" as const,
    keyword,
    monthlyTrend: [],
    searchVolume: options.searchVolume ?? 500,
    source: "related" as const,
  };
  return { ...value, variants: [value] };
}

function renderTable(overrides: Partial<Parameters<typeof ResearchResultsTable>[0]> = {}) {
  const handlers = {
    onActiveChange: vi.fn(),
    onAddSelected: vi.fn(),
    onDeeper: vi.fn(),
    onSaveSelected: vi.fn(),
    onSelectionChange: vi.fn(),
    onToggleSave: vi.fn(),
  };
  render(
    <ResearchResultsTable
      activeKeyword={null}
      cached
      canRemoveSaved
      deeper={{
        cached: false,
        costCents: 6,
        nextLimit: 500,
        payment: paymentQuote({
          charge: { value: "0.06", unit: { kind: "currency", code: "USD" }, certainty: "estimate" },
        }),
      }}
      fetchedAt="2026-07-22T10:00:00.000Z"
      fetchedCount={2}
      filterCount={0}
      onOpenFilters={vi.fn()}
      rows={[row("seo tool"), row("tracked", { alreadyTracked: true })]}
      seed="seo"
      selectedKeywords={[]}
      totalCount={2}
      {...handlers}
      {...overrides}
    />,
  );
  return handlers;
}

function resultRows() {
  return within(screen.getByTestId("research-results-table-body")).getAllByRole("row");
}

describe("ResearchResultsTable", () => {
  it("uses normalized stable IDs while retaining keyword-string selections", () => {
    const rows = researchResultsTableRows([row("SEO-tool")]);
    const reformatted = researchResultsTableRows([row("seo tool")]);

    expect(rows[0]?.id).toBe(reformatted[0]?.id);
    const selection = researchResultsSelectionIds(rows, ["SEO-tool"]);
    expect(researchResultsSelectedKeywords(rows, selection, ["hidden keyword"])).toEqual([
      "hidden keyword",
      "SEO-tool",
    ]);
  });

  it("keeps detail activation separate from bulk selection and excludes tracked rows", () => {
    const { onActiveChange, onSelectionChange } = renderTable();
    const researchRow = screen.getByRole("row", { name: /seo tool/i });

    expect(screen.queryByRole("checkbox", { name: "Select tracked" })).not.toBeInTheDocument();
    fireEvent.click(researchRow);
    expect(onActiveChange).toHaveBeenCalledWith(expect.objectContaining({ keyword: "seo tool" }));
    expect(onSelectionChange).not.toHaveBeenCalled();

    fireEvent.click(within(researchRow).getByRole("checkbox", { name: "Select seo tool" }));
    expect(onSelectionChange).toHaveBeenCalledWith(["seo tool"]);
    expect(onActiveChange).toHaveBeenCalledOnce();
  });

  it("uses client sorting with volume descending as the default", () => {
    renderTable({ rows: [row("high", { searchVolume: 900 }), row("low", { searchVolume: 100 })] });

    expect(resultRows()[0]).toHaveTextContent("high");
    fireEvent.click(screen.getByRole("button", { name: "Sort Volume ascending" }));
    expect(resultRows()[0]).toHaveTextContent("low");
    fireEvent.click(screen.getByRole("button", { name: "Clear Volume sorting" }));
    expect(resultRows()[0]).toHaveTextContent("high");
  });

  it("paginates client rows with the T3 page-size contract", () => {
    const rows = Array.from({ length: 51 }, (_, index) =>
      row(`keyword ${index + 1}`, { searchVolume: 51 - index }),
    );
    renderTable({ deeper: null, fetchedCount: rows.length, rows, totalCount: rows.length });

    expect(screen.getByText("1-50 of 51")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("51-51 of 51")).toBeInTheDocument();
    expect(screen.getByText("keyword 51")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rows per page" }));
    fireEvent.click(within(screen.getByRole("menu")).getByText("25"));
    expect(screen.getByText("1-25 of 51")).toBeInTheDocument();
  });

  it("shows the priced deeper-run footer and triggers the deeper lookup", () => {
    const { onDeeper } = renderTable();

    const deeperButton = screen.getByRole("button", { name: /run with 500 results/ });
    expect(deeperButton).toHaveTextContent("≈ $0.06");
    expect(screen.getByText(/Showing all 2 fetched/)).toBeInTheDocument();
    fireEvent.click(deeperButton);
    expect(onDeeper).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
  });

  it("keeps stored rows sortable, paginated and exportable without mutation controls", () => {
    const rows = Array.from({ length: 51 }, (_, index) => row(`keyword ${index + 1}`));
    renderTable({
      deeper: null,
      fetchedCount: rows.length,
      readOnly: true,
      rows,
      storedFreshness: {
        fetchedAt: "2026-08-01T10:00:00.000Z",
        freshUntil: "2026-08-31T10:00:00.000Z",
        stale: true,
      },
      totalCount: rows.length,
    });

    expect(screen.getByTestId("stored-result-freshness")).toHaveTextContent("Past refresh window");
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Add .*to tracking/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Save .*for later/)).not.toBeInTheDocument();
    expect(screen.getByText("1-50 of 51")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("51-51 of 51")).toBeInTheDocument();
  });

  it("keeps filters next to export and omits the redundant top result summary", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-23T16:00:00.000Z"));
    renderTable({ fetchedAt: "2026-07-22T10:00:00.000Z" });

    expect(screen.queryByText(/of 2 keywords - cached yesterday/)).not.toBeInTheDocument();
    const actions = screen.getByTestId("research-table-actions");
    expect(within(actions).getByRole("button", { name: /Filters/ })).toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: "Export" })).toBeInTheDocument();
  });

  it("keeps selected bulk actions and their matrix check count", () => {
    const { onAddSelected, onSaveSelected } = renderTable({
      selectedKeywords: ["seo tool"],
      trackingMarketCount: 3,
    });

    expect(screen.getByText("1 selected")).toBeInTheDocument();
    const addButton = screen.getByRole("button", { name: /Add 1 to tracking/ });
    expect(addButton).toHaveTextContent("+3 checks per run");
    expect(addButton).not.toHaveTextContent("$");
    fireEvent.click(addButton);
    expect(onAddSelected).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Save 1 for later" }));
    expect(onSaveSelected).toHaveBeenCalledWith([expect.objectContaining({ keyword: "seo tool" })]);
  });

  it("renders unavailable metrics, active state, and an empty filtered result", () => {
    const { rerender } = render(
      <ResearchResultsTable
        activeKeyword="seo tool"
        cached
        canRemoveSaved
        deeper={null}
        fetchedAt="2026-07-22T10:00:00.000Z"
        fetchedCount={1}
        filterCount={0}
        metricsAvailable={false}
        onActiveChange={vi.fn()}
        onAddSelected={vi.fn()}
        onDeeper={vi.fn()}
        onOpenFilters={vi.fn()}
        onSaveSelected={vi.fn()}
        onSelectionChange={vi.fn()}
        onToggleSave={vi.fn()}
        rows={[row("seo tool")]}
        seed="seo"
        selectedKeywords={[]}
        totalCount={1}
      />,
    );
    const activeRow = screen.getByRole("row", { name: /seo tool/i });
    expect(activeRow).toHaveClass("!bg-accent-soft", "![--dt-row-background:var(--accent-soft)]");
    expect(activeRow.className).not.toContain("shadow-[inset");
    const selectionCell = within(activeRow)
      .getByRole("checkbox", { name: "Select seo tool" })
      .closest('[data-column-id="selection"]');
    expect(selectionCell).toHaveAttribute("data-column-id", "selection");
    expect(activeRow.querySelector('[data-column-id="keyword"]')).toBeInTheDocument();
    for (const label of [
      "Search volume unavailable",
      "Search trend unavailable",
      "KD unavailable",
      "CPC unavailable",
    ]) {
      expect(screen.getByLabelText(label)).toHaveTextContent("n/a");
    }

    rerender(
      <ResearchResultsTable
        activeKeyword={null}
        cached
        canRemoveSaved
        deeper={null}
        fetchedAt="2026-07-22T10:00:00.000Z"
        fetchedCount={0}
        filterCount={1}
        onActiveChange={vi.fn()}
        onAddSelected={vi.fn()}
        onDeeper={vi.fn()}
        onOpenFilters={vi.fn()}
        onSaveSelected={vi.fn()}
        onSelectionChange={vi.fn()}
        onToggleSave={vi.fn()}
        rows={[]}
        seed="seo"
        selectedKeywords={[]}
        totalCount={1}
      />,
    );
    expect(screen.getByText("No keywords match these filters.")).toBeInTheDocument();
  });

  it("preserves saved affordances and prevents the bookmark from opening a row", () => {
    const { onActiveChange, onToggleSave } = renderTable({
      rows: [
        row("saved keyword", { alreadySaved: true }),
        row("tracked keyword", { alreadySaved: true, alreadyTracked: true }),
      ],
    });
    const savedRow = screen.getByRole("row", { name: /saved keyword/i });
    const trackedRow = screen.getByRole("row", { name: /tracked keyword/i });

    expect(within(savedRow).getByText("Saved")).toBeInTheDocument();
    expect(within(savedRow).getByRole("button", { name: "Remove from saved" })).toBeInTheDocument();
    expect(within(trackedRow).getByText("Tracked")).toBeInTheDocument();
    expect(within(trackedRow).queryByText("Saved")).not.toBeInTheDocument();

    fireEvent.click(within(savedRow).getByRole("button", { name: "Remove from saved" }));
    expect(onToggleSave).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: "saved keyword" }),
    );
    expect(onActiveChange).not.toHaveBeenCalled();
  });

  it("keeps responsive selection groups and the card-owned table frame", () => {
    renderTable({ selectedKeywords: ["seo tool"] });

    expect(screen.getByTestId("research-selection-toolbar")).toHaveClass("@container", "grid");
    expect(screen.getByTestId("research-selection-actions")).toHaveClass(
      "grid",
      "@lg:grid-cols-2",
      "@4xl:flex",
    );
    expect(screen.getByTestId("research-results-viewport")).toHaveClass("min-w-0");
    expect(
      within(screen.getByTestId("research-results-viewport")).getByRole("table"),
    ).toHaveAttribute("data-bordered", "false");
  });
});

it("exports the same ascending CPC order as the filtered table, with missing metrics last", async () => {
  const high = { ...row("high"), cpcCents: 200 };
  const low = { ...row("low"), cpcCents: 10 };
  renderTable({ rows: [high, row("missing"), low] });
  fireEvent.click(screen.getByRole("button", { name: "Sort Cost per click ascending" }));
  expect(resultRows()[0]).toHaveTextContent("low");
  expect(resultRows().at(-1)).toHaveTextContent("missing");
  fireEvent.click(screen.getByRole("button", { name: "Export" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Export CSV" }));
  const csv = vi.mocked(downloadTextFile).mock.calls.at(-1)?.[0] ?? "";
  expect(
    csv
      .split("\n")
      .slice(1)
      .map((line) => line.split(",")[0]),
  ).toEqual(["low", "high", "missing"]);
});

function weakSpotControls(): WeakSpotControls {
  return { busy: false, check: vi.fn(), dismissNotice: vi.fn(), notice: null, running: null };
}

it("checks the selection for weak spots and explains the limit when it is exceeded", () => {
  const weakSpots = weakSpotControls();
  renderTable({ selectedKeywords: ["seo tool"], weakSpots });
  fireEvent.click(screen.getByRole("button", { name: "Find weak spots (1)" }));
  expect(weakSpots.check).toHaveBeenCalledWith(["seo tool"]);
  expect(screen.queryByText("Up to 100 keywords at a time")).not.toBeInTheDocument();
});

it.each([
  [100, true],
  [101, false],
])("allows %i selected keywords: %s", (count, allowed) => {
  renderTable({
    selectedKeywords: Array.from({ length: count }, (_, index) => `keyword ${index}`),
    weakSpots: weakSpotControls(),
  });
  const button = screen.getByRole("button", { name: `Find weak spots (${count})` });
  expect(button.hasAttribute("disabled")).toBe(!allowed);
  if (!allowed) expect(button).toHaveAccessibleDescription("Up to 100 keywords at a time");
});

it("offers no weak spot check without an action", () => {
  renderTable({ selectedKeywords: ["seo tool"] });
  expect(screen.queryByRole("button", { name: /Find weak spots/ })).not.toBeInTheDocument();
});

it("sorts by weak spots, then best position, and keeps unchecked keywords last both ways", () => {
  const firstPlace = { ...row("first place"), serpStrength: weakSpotStrengths.easy };
  const secondPlace = { ...row("second place"), serpStrength: weakSpotStrengths.few };
  const hard = { ...row("hard"), serpStrength: weakSpotStrengths.hard };
  renderTable({ rows: [row("unchecked"), hard, secondPlace, firstPlace] });
  const order = () =>
    resultRows().map((item) => item.textContent?.match(/first|second|hard|unch/)?.[0]);

  fireEvent.click(screen.getByRole("button", { name: "Sort Weak spots descending" }));
  expect(order()).toEqual(["first", "second", "hard", "unch"]);
  fireEvent.click(screen.getByRole("button", { name: "Sort Weak spots ascending" }));
  expect(order()).toEqual(["hard", "second", "first", "unch"]);
});
