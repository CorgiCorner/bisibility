import { renderWithBacklinksMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BacklinksTable, type BacklinksTableProps } from "./BacklinksTable";
import { backlinksSnapshotFixture } from "./backlinks-fixtures";

const now = new Date("2026-07-24T12:00:00.000Z");

function renderTable(
  overrides: Partial<BacklinksTableProps> = {},
  options: Parameters<typeof render>[1] = {},
) {
  return render(
    <BacklinksTable
      fetchedRowCount={backlinksSnapshotFixture.fetchedRowCount}
      now={now}
      rows={backlinksSnapshotFixture.rows}
      target={backlinksSnapshotFixture.target}
      totalDomains={backlinksSnapshotFixture.summary.referringDomainsTotal}
      totalRowsAvailable={backlinksSnapshotFixture.totalRowsAvailable}
      {...overrides}
    />,
    options,
  );
}

describe("BacklinksTable", () => {
  it("renders semantic view tabs and domain-count filter chips", () => {
    renderTable();

    const tablist = screen.getByRole("tablist", { name: "Backlinks views" });
    expect(tablist).toBeInTheDocument();
    expect(tablist).toHaveClass("flex-wrap");
    expect(tablist).not.toHaveClass("overflow-x-auto");
    expect(screen.getByRole("tab", { name: "Backlinks" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("radio", { name: "One per domain" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "All links" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: /All 48 domains/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New 30d 3 domains/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Lost 30d 1 domain/ })).toBeInTheDocument();
  });

  it("expands domains, collapses identical runs, and reveals all rows", () => {
    renderTable();

    fireEvent.click(screen.getByRole("button", { name: "Expand toolindex.app" }));
    expect(screen.getByText("34 more pages carry the same footer link")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.queryByText("34 more pages carry the same footer link")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse toolindex.app" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("operates expandable rows from the keyboard", async () => {
    const user = userEvent.setup();
    renderTable();

    screen.getByRole("button", { name: "Expand deskreview.io" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Collapse deskreview.io" })).toBeInTheDocument();
    await user.keyboard(" ");
    expect(screen.getByRole("button", { name: "Expand deskreview.io" })).toBeInTheDocument();
  });

  it("dims and strikes lost domains and renders the lost-date pill", () => {
    renderTable({
      rows: backlinksSnapshotFixture.rows.map((row) =>
        row.status === "lost"
          ? {
              ...row,
              sourceDomain: "archive.example.com",
              sourceUrl: "https://archive.example.com/minimalist-desks",
            }
          : row,
      ),
    });

    const source = screen.getByText("archive.example.com");
    const lostRow = source.closest("button");
    expect(lostRow).toHaveAttribute("data-status", "lost");
    expect(lostRow).toHaveClass("text-fg-muted");
    expect(source).toHaveClass("line-through");
    expect(within(lostRow as HTMLElement).getByText("lost Jul 12")).toBeInTheDocument();
    expect(lostRow).toHaveAccessibleName("archive.example.com lost Jul 12");
  });

  it("turns spam values amber at the 5 point threshold", () => {
    renderTable();

    expect(screen.getByText("6.0")).toHaveClass("text-yellow-text");
    expect(screen.getByText("4.0")).not.toHaveClass("text-yellow-text");
  });

  it("formats displayed metrics and human-facing flags with the active locale", () => {
    renderTable(
      {
        rows: [
          {
            ...backlinksSnapshotFixture.rows[0],
            flags: ["nofollow", "sitewide"],
            spamScore: 6,
          },
        ],
      },
      { locale: "es-ES" },
    );

    expect(screen.getByText("6,0")).toHaveClass("text-yellow-text");
    expect(screen.getByText("Nofollow")).toBeInTheDocument();
    expect(screen.getByText("Sitewide")).toBeInTheDocument();
  });

  it.each([
    ["Referring domains", "Referring domain view within fetched rows (100 of 1,685)"],
    ["Top pages", "Top page view within fetched rows (100 of 1,685)"],
    ["Anchors", "Anchor view within fetched rows (100 of 1,685)"],
  ])("labels the %s aggregation as within fetched rows", (tab, label) => {
    renderTable();

    fireEvent.click(screen.getByRole("tab", { name: tab }));
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("does not expose an unverified broken-backlinks filter or false 200 claim", () => {
    renderTable({ initialFilter: "broken", onLoadMore: vi.fn() });

    expect(screen.queryByRole("button", { name: /^Broken/ })).not.toBeInTheDocument();
    expect(screen.queryByText("No broken backlinks")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Every URL that other sites link to currently returns a 200/),
    ).not.toBeInTheDocument();
  });

  it("renders interactive Referring domains sorting, child row expansion, and hides slice toggle on aggregate tabs", async () => {
    const user = userEvent.setup();
    renderTable();

    expect(screen.getByRole("radio", { name: "One per domain" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Referring domains" }));

    expect(screen.queryByRole("radio", { name: "One per domain" })).not.toBeInTheDocument();
    expect(window.location.search).toContain("view=referring_domains");

    const drHeader = screen.getByRole("button", { name: /Sort Domain Rating descending/i });
    await user.click(drHeader);
    expect(drHeader).toHaveAttribute("aria-pressed", "true");
    expect(drHeader).toHaveAccessibleName(/Sort Domain Rating ascending/i);
    expect(drHeader.closest("[data-sort]")).toHaveAttribute("data-sort", "descending");

    const expandDomainBtn = screen.getByRole("button", { name: /toolindex\.app/i });
    await user.click(expandDomainBtn);
    expect(expandDomainBtn).toHaveAttribute("aria-expanded", "true");
    const showAllBtn = screen.getByRole("button", { name: /Show all/i });
    expect(showAllBtn).toHaveTextContent("+16 more");
    await user.click(showAllBtn);
    expect(screen.getAllByText(/https:\/\/toolindex\.app/i)).toHaveLength(36);

    await user.click(screen.getByRole("tab", { name: "Anchors" }));
    expect(screen.queryByRole("button", { name: /Show all/i })).not.toBeInTheDocument();
    window.history.replaceState(null, "", "/");
  });

  it("loads and appends 100 more backlink rows", async () => {
    const appended = {
      ...backlinksSnapshotFixture.rows[0],
      sourceDomain: "loaded.example",
      sourceUrl: "https://loaded.example/review",
    };
    const onLoadMore = vi.fn(async () => ({
      ...backlinksSnapshotFixture,
      costCents: 1,
      fetchedRowCount: 200,
      rows: [appended],
    }));
    renderTable({ loadMoreEstimateCents: 1, onLoadMore });

    fireEvent.click(screen.getByRole("button", { name: /Load 100 more/ }));

    await waitFor(() => expect(onLoadMore).toHaveBeenCalledOnce());
    expect(await screen.findByText("loaded.example")).toBeInTheDocument();
    expect(screen.getByText("Fetched 200 of 1,685 links")).toBeInTheDocument();
  });

  it("hides backlink-row filters and exports the filtered referring-domain slice when loaded", async () => {
    const user = userEvent.setup();
    const createObjectUrl = vi.fn(() => "blob:mock-rd");
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectUrl,
      revokeObjectURL: revokeObjectUrl,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    try {
      renderTable({
        initialView: "referring_domains",
        referringDomainsProps: {
          includeSubdomains: true,
          initialData: {
            fetchedAt: "2026-07-24T12:00:00.000Z",
            fetchedCount: 2,
            hasMore: false,
            nextOffset: 2,
            rows: [
              {
                backlinks: 14,
                dofollowBacklinks: 12,
                domain: "alpha.example",
                firstSeen: "2026-06-01",
                lostAt: null,
                rank: 82,
                referringPages: 5,
                spamScore: 3,
              },
              {
                backlinks: 30,
                dofollowBacklinks: 25,
                domain: "zeta.example",
                firstSeen: "2026-05-15",
                lostAt: null,
                rank: 64,
                referringPages: 9,
                spamScore: 1,
              },
            ],
            totalCount: 2,
          },
          projectId: "prj_1",
          targetScope: "site",
        },
      });

      expect(screen.queryByRole("button", { name: /Filters/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /All 48 domains/ })).not.toBeInTheDocument();

      await user.type(screen.getByRole("searchbox", { name: "Filter referring domains" }), "zeta");
      await waitFor(() => expect(screen.queryByText("alpha.example")).not.toBeInTheDocument());

      await user.click(screen.getByRole("button", { name: /Export/i }));
      await user.click(await screen.findByRole("menuitem", { name: /CSV/i }));
      const blob = (createObjectUrl.mock.calls.at(-1) as unknown[] | undefined)?.[0] as Blob;
      const csv = await blob.text();
      expect(csv).toContain("zeta.example");
      expect(csv).not.toContain("alpha.example");
    } finally {
      clickSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
