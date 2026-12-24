import { keywordRows } from "@/components/keywords/keywords-fixtures";
import { emptyKeywordFilters } from "@/lib/keywords/keyword-filter-model";
import { stubBlobDownload } from "@/tests/blob-download";
import { routerMock, setNavigationState } from "@/tests/next-navigation";
import { stubResizeObserver } from "@/tests/observers";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPendingGrid } from "./KeywordsGrid.test-helpers";
import { rankPoint, rankQualityRow } from "./keyword-rank-quality.test-fixture";

const mocks = vi.hoisted(() => ({ exportKeywords: vi.fn() }));

vi.mock("@/lib/actions/keyword-export-action", () => ({ exportKeywords: mocks.exportKeywords }));
vi.mock("@/components/keywords/import/ImportCsvWizard", () => ({
  ImportCsvWizard: () => null,
}));
beforeEach(() => {
  vi.clearAllMocks();
  setNavigationState({ pathname: "/app/prj_1/rank-tracker" });
  mocks.exportKeywords.mockResolvedValue({
    content: "keyword\n",
    count: 1,
    encoding: "utf8",
    filename: "keywords.csv",
    mimeType: "text/csv",
  });
  stubResizeObserver();
  stubBlobDownload();
  // biome-ignore lint/suspicious/noDocumentCookie: jsdom cookie reset mirrors the browser contract.
  document.cookie = "pref_density=; path=/; max-age=0";
});

describe("KeywordsGrid pending state", () => {
  it("keeps report controls and hides the keyword table until Local setup is complete", () => {
    renderPendingGrid({
      local: {
        context: { state: "missing", choices: [], selection: null },
        facts: [],
        summary: null,
        unsupportedFilters: false,
      },
      reportControls: <p>Local setup</p>,
      rows: [],
      totalCount: 1,
    });

    expect(screen.getByText("Local setup")).toBeVisible();
    expect(screen.queryByTestId("keywords-grid-viewport")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add keyword" })).toBeVisible();
  });

  it("keeps the keyword table and pagination within the workspace viewport", () => {
    renderPendingGrid({ providerConnected: true, rows: [keywordRows[0]] });

    const viewport = screen.getByTestId("keywords-grid-viewport");
    expect(viewport).toHaveInlineStyle({ minHeight: "calc(298px + 2rem)" });
    expect(viewport).toContainElement(screen.getByTestId("data-table-footer"));
  });

  it("picks Search Console suggestions then opens the add drawer with them joined", async () => {
    const importTopQueriesAction = vi.fn(async () => ({
      hidden: [],
      hiddenCount: 0,
      queries: ["open source rank tracker", "rank tracking for agencies"],
      suggestions: [{ query: "open source rank tracker" }, { query: "rank tracking for agencies" }],
    }));
    renderPendingGrid({
      importTopQueriesAction,
      rows: [],
      searchConsoleConnected: true,
      totalCount: 0,
    });

    // The primary action stays in the header, without the import menu the card already offers.
    const add = screen.getByRole("button", { name: "Add keyword" });
    expect(add).toHaveAttribute("data-variant", "primary");
    expect(
      screen.getByRole("navigation", { name: "Rank Tracker views" }).parentElement,
    ).toContainElement(add);
    expect(screen.queryByRole("button", { name: "Add keyword options" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Import from Search Console" }));

    await waitFor(() =>
      expect(importTopQueriesAction).toHaveBeenCalledWith({ limit: 50, projectId: "prj_1" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /Add 2 keywords/i }));

    expect(
      await screen.findByRole("textbox", { name: "Keywords" }, { timeout: 10_000 }),
    ).toHaveValue("open source rank tracker\nrank tracking for agencies");
  }, 15_000);

  it("labels the first completed observation as new", async () => {
    const row = rankQualityRow();
    row.rankQuality = {
      ...row.rankQuality,
      baseline: null,
      comparison: "unavailable",
      event: "first",
      movement: null,
    };
    renderPendingGrid({
      providerConnected: true,
      rows: [{ ...row, positionBaseline: null, previousPosition: null }],
    });

    expect(await screen.findByText("New")).toHaveAttribute("aria-label", "First observation");
  });

  it("renders pending keywords in the normal management grid", async () => {
    renderPendingGrid({}, null, true);

    expect(screen.queryByText("No rankings yet")).not.toBeInTheDocument();
    expect(screen.queryByText(/ready for the first rank check/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Grouped|Flat/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Device scope" })).toHaveTextContent("All devices");
    expect(screen.queryByRole("radio", { name: /device scope/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /all keywords/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Display" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /filters/i })).toBeInTheDocument();
    const add = screen.getByRole("button", { name: "Add keyword" });
    const tabs = screen.getByRole("navigation", { name: "Rank Tracker views" });
    expect(tabs.parentElement).toContainElement(add);
    expect(add.closest("[data-keywords-toolbar]")).toBeNull();
    expect(screen.getByRole("button", { name: "Add keyword options" })).toBeInTheDocument();
    // Devices are shown inline in the keyword cell, never as a separate column.
    expect(screen.queryByRole("columnheader", { name: /device/i })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /schedule/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sort Position descending" }));
    expect(routerMock.push).toHaveBeenCalledWith(expect.stringMatching(/dir=desc.*page=1/));
    const position = screen.getByRole("columnheader", { name: "Pos" });
    expect(position).toHaveAttribute("title", "Position");
    expect(position).toHaveAttribute("aria-sort", "ascending");
    expect(await screen.findByText(keywordRows[0].keyword)).toBeInTheDocument();
    expect(
      await screen.findAllByText("Recorded time unavailable", {}, { timeout: 10_000 }),
    ).toHaveLength(2);
    expect(screen.queryByText("No data")).not.toBeInTheDocument();
  }, 15_000);

  it("labels a completed check with proven absence without a synthetic position", async () => {
    const row = rankQualityRow();
    row.rankQuality.current = rankPoint({
      evidence: "known_absent",
      position: null,
      reportedPosition: null,
    });
    renderPendingGrid({
      rows: [{ ...row, hasRankData: false, lastCheckStatus: "completed", position: 101 }],
    });

    expect(await screen.findByText("Not found in measured scope")).toBeInTheDocument();
    expect(screen.queryByText("#101")).not.toBeInTheDocument();
  });

  it("refreshes RSC data without navigating or clearing table search state", () => {
    renderPendingGrid();

    const search = screen.getByRole("searchbox", { name: "Search keywords" });
    fireEvent.change(search, { target: { value: "rank tracker" } });
    fireEvent.click(screen.getByRole("button", { name: "More table actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Refresh table" }));

    expect(routerMock.refresh).toHaveBeenCalledOnce();
    expect(routerMock.push).not.toHaveBeenCalled();
    expect(routerMock.replace).not.toHaveBeenCalled();
    expect(search).toHaveValue("rank tracker");
  });

  it("passes the supplied initial density to the grid", () => {
    renderPendingGrid({ initialDensity: "compact" });

    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(screen.getByRole("button", { name: "Table density" })).toHaveTextContent("Compact");
  });

  it("persists density changes to a cookie and keeps the selection", () => {
    renderPendingGrid({ initialDensity: "standard" });

    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.click(screen.getByRole("button", { name: "Table density" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Compact" }));

    expect(document.cookie).toContain("pref_density=compact");
    expect(screen.getByRole("button", { name: "Table density" })).toHaveTextContent("Compact");
  });

  it("commits server search on Enter without navigating on each keystroke", () => {
    setNavigationState({
      pathname: "/app/prj_1/rank-tracker",
      searchParams: { device: "desktop", page: "3" },
    });
    renderPendingGrid(
      {
        matchedTargetCount: 100,
        page: 3,
        pageCount: 3,
        pageSize: 25,
        query: {
          filters: { ...emptyKeywordFilters },
          grouped: false,
          lens: { device: "desktop", locationId: null },
          page: 3,
          pageSize: 25,
          savedViewId: null,
          search: "",
          sort: { direction: "asc", field: "position" },
        },
        totalCount: 2,
      },
      null,
      true,
    );
    const search = screen.getByRole("searchbox", { name: "Search keywords" });
    fireEvent.change(search, { target: { value: "rank" } });
    expect(routerMock.push).not.toHaveBeenCalledWith(expect.stringContaining("q=rank"));
    fireEvent.click(screen.getByRole("button", { name: "Device scope" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Mobile" }));
    expect(routerMock.push).toHaveBeenLastCalledWith(
      expect.stringMatching(/q=rank.*device=mobile.*page=1/),
    );
    const callsAfterScope = routerMock.push.mock.calls.length;
    fireEvent.keyDown(search, { key: "Enter" });
    expect(routerMock.push).toHaveBeenCalledTimes(callsAfterScope);
  });

  it("submits the canonical flat query instead of current-page IDs", async () => {
    const query = {
      filters: { ...emptyKeywordFilters, wrongUrl: true },
      grouped: false,
      lens: { device: "desktop" as const, locationId: null },
      page: 3,
      pageSize: 25 as const,
      savedViewId: null,
      search: "rank",
      sort: { direction: "asc" as const, field: "position" as const },
    };
    renderPendingGrid({
      matchedTargetCount: 80,
      page: 3,
      pageCount: 4,
      pageSize: 25,
      query,
      totalCount: 100,
    });
    fireEvent.click(screen.getByRole("button", { name: "More table actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export" }));
    expect(
      await screen.findByText("Export 80 filtered keywords", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() =>
      expect(mocks.exportKeywords).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: "prj_1",
          selection: { mode: "query", query },
        }),
      ),
    );
    expect(mocks.exportKeywords.mock.calls[0]?.[0]).not.toHaveProperty("keywordIds");
  }, 15_000);

  it("pushes consecutive deliberate search and lens transitions", () => {
    setNavigationState({
      pathname: "/app/prj_1/rank-tracker",
      searchParams: { device: "desktop", page: "3" },
    });
    renderPendingGrid(
      {
        matchedTargetCount: 100,
        page: 3,
        pageCount: 4,
        pageSize: 25,
        totalCount: 100,
        query: {
          filters: { ...emptyKeywordFilters },
          grouped: false,
          lens: { device: "desktop", locationId: null },
          page: 3,
          pageSize: 25,
          savedViewId: null,
          search: "",
          sort: { direction: "asc", field: "position" },
        },
      },
      null,
      true,
    );
    const search = screen.getByRole("searchbox", { name: "Search keywords" });
    fireEvent.change(search, { target: { value: "first" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Device scope" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Mobile" }));

    expect(routerMock.push).toHaveBeenCalledTimes(2);
    expect(routerMock.push.mock.calls[0]?.[0]).toContain("q=first");
    expect(routerMock.push.mock.calls[1]?.[0]).toContain("device=mobile");
    expect(routerMock.push.mock.calls[1]?.[0]).toContain("q=first");
    expect(routerMock.replace).not.toHaveBeenCalled();
  });
});
