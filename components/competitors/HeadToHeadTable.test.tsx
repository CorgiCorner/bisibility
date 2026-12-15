import { renderWithCompetitorsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import {
  buildCompetitorMarket,
  emptyCompetitorFilter,
} from "@/lib/competitors/competitor-market-model";
import type { CompetitorMarketData } from "@/lib/competitors/types";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HeadToHeadTable } from "./HeadToHeadTable";

describe("HeadToHeadTable", () => {
  it("keeps one separator between the header, no-competitors notice, and table header", () => {
    const market = buildCompetitorMarket(
      {
        allColumns: [{ domain: "example.com", kind: "You" as const, label: "You" }],
        competitorCount: 0,
        device: "desktop",
        engine: "google",
        key: "location_us::desktop::google",
        languageLabel: "English",
        location: "United States",
        locationId: "location_us",
        locationKind: "country",
        observations: [],
        tags: [],
        trackedKeywordCount: 0,
      } satisfies CompetitorMarketData,
      emptyCompetitorFilter,
    );

    const { container } = render(<HeadToHeadTable market={market} onExport={vi.fn()} />);

    const card = container.firstElementChild;
    const header = screen
      .getByText("Shared keywords · head-to-head")
      .closest("div[class*='min-w-0']")?.parentElement;
    const notice = screen.getByText(
      "Add at least one competitor to compare head-to-head rankings.",
    );
    const tableHeader = screen.getByText("Keyword").closest("[data-table-header-border]");

    expect(card).toHaveClass("border", "border-border");
    expect(header).toHaveClass("border-b", "border-border");
    expect(notice).not.toHaveClass("border-b", "border-t");
    expect(tableHeader).toHaveClass("border-y", "border-border");
  });

  it("shows You plus top three competitors and expands the remaining columns explicitly", () => {
    const columns = [
      { domain: "example.com", kind: "You" as const, label: "You" },
      ...Array.from({ length: 5 }, (_, index) => ({
        domain: `competitor-${index}.dev`,
        kind: "Managed" as const,
        label: `Competitor ${index}`,
      })),
    ];
    const market = buildCompetitorMarket(
      {
        allColumns: columns,
        competitorCount: 5,
        device: "desktop",
        engine: "google",
        key: "location_us::desktop::google",
        languageLabel: "English",
        location: "United States",
        locationId: "location_us",
        locationKind: "country",
        observations: [
          {
            completed: true,
            id: "kw_1",
            keyword: "rank tracker",
            ranked: true,
            ranks: Object.fromEntries(columns.map((column, index) => [column.domain, index + 1])),
            tags: [],
            volume: 1_000,
          },
        ],
        tags: [],
        trackedKeywordCount: 1,
      } satisfies CompetitorMarketData,
      emptyCompetitorFilter,
    );

    render(<HeadToHeadTable market={market} onExport={vi.fn()} />);

    expect(
      screen.getByText("United States / English / Desktop · 1 shared of 1 tracked"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+2 more" })).toBeInTheDocument();
    expect(screen.queryByText("Competitor 4")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+2 more" }));
    expect(screen.getByText("Competitor 4")).toBeInTheDocument();
  });

  it("renders large markets in bounded pages", () => {
    const column = { domain: "example.com", kind: "You" as const, label: "You" };
    const market = buildCompetitorMarket(
      {
        allColumns: [column],
        competitorCount: 0,
        device: "desktop",
        engine: "google",
        key: "location_us::desktop::google",
        languageLabel: "English",
        location: "United States",
        locationId: "location_us",
        locationKind: "country",
        observations: Array.from({ length: 250 }, (_, index) => ({
          completed: true,
          id: `kw_${index}`,
          keyword: `keyword ${index}`,
          ranked: true,
          ranks: { "example.com": index + 1 },
          tags: [],
          volume: 1_000 - index,
        })),
        tags: [],
        trackedKeywordCount: 250,
      },
      emptyCompetitorFilter,
    );

    render(<HeadToHeadTable market={market} onExport={vi.fn()} />);

    expect(screen.getByText("keyword 99")).toBeInTheDocument();
    expect(screen.queryByText("keyword 100")).not.toBeInTheDocument();
    expect(screen.getByText("keyword 98").closest("div[style]")).toHaveClass("border-b");
    expect(screen.getByText("keyword 99").closest("div[style]")).not.toHaveClass("border-b");
    fireEvent.click(screen.getByRole("button", { name: "Show 100 more" }));
    expect(screen.getByText("keyword 199")).toBeInTheDocument();
    expect(screen.queryByText("keyword 200")).not.toBeInTheDocument();
  });

  it("filters content gap rows and links keywords to Rank Tracker and competitors to Domain Overview", () => {
    const market = buildCompetitorMarket(
      {
        allColumns: [
          { domain: "example.com", kind: "You" as const, label: "You" },
          { domain: "rival.io", kind: "Managed" as const, label: "Rival" },
        ],
        competitorCount: 1,
        device: "desktop",
        engine: "google",
        key: "location_us::desktop::google",
        languageLabel: "English",
        location: "United States",
        locationId: "location_us",
        locationKind: "country",
        observations: [
          {
            completed: true,
            id: "kw_win",
            keyword: "winning keyword",
            ranked: true,
            ranks: { "example.com": 2, "rival.io": 9 },
            tags: [],
            volume: 500,
          },
          {
            completed: true,
            id: "kw_behind",
            keyword: "behind keyword",
            ranked: true,
            ranks: { "example.com": 14, "rival.io": 3 },
            tags: [],
            volume: 800,
          },
          {
            completed: true,
            id: "kw_missing",
            keyword: "missing keyword",
            ranked: false,
            ranks: { "example.com": null, "rival.io": 4 },
            tags: [],
            volume: 400,
          },
        ],
        tags: [],
        trackedKeywordCount: 3,
      } satisfies CompetitorMarketData,
      emptyCompetitorFilter,
    );

    render(<HeadToHeadTable market={market} onExport={vi.fn()} projectRef="prj_demo" />);

    expect(screen.getByRole("link", { name: "Rival" })).toHaveAttribute(
      "href",
      "/app/prj_demo/domain-overview?domain=rival.io",
    );
    expect(screen.getByRole("link", { name: "winning keyword" })).toHaveAttribute(
      "href",
      "/app/prj_demo/rank-tracker/kw_win",
    );

    fireEvent.click(screen.getByRole("button", { name: "Losing (1)" }));
    expect(screen.queryByRole("link", { name: "winning keyword" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "behind keyword" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "missing keyword" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Missing rank (1)" }));
    expect(screen.queryByRole("link", { name: "behind keyword" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "missing keyword" })).toBeInTheDocument();
  });

  it("includes hidden 4th+ competitor columns in Missing rank while excluding unconfirmed absences, and exports filtered rows", () => {
    const market = buildCompetitorMarket(
      {
        allColumns: [
          { domain: "example.com", kind: "You", label: "Example" },
          { domain: "c1.io", kind: "Managed", label: "C1" },
          { domain: "c2.io", kind: "Managed", label: "C2" },
          { domain: "c3.io", kind: "Managed", label: "C3" },
          { domain: "hidden.io", kind: "Managed", label: "Hidden" },
        ],
        competitorCount: 4,
        device: "desktop",
        engine: "google",
        key: "us-desktop",
        languageLabel: "English",
        location: "United States",
        locationId: "us",
        locationKind: "country",
        observations: [
          {
            completed: true,
            id: "kw_unproven",
            keyword: "unproven missing",
            quality: {
              "example.com": {
                evidence: "unknown",
                freshness: "fresh",
                reason: "unproven_absence",
              },
            },
            ranked: true,
            ranks: {
              "example.com": null,
              "c1.io": 3,
              "c2.io": null,
              "c3.io": null,
              "hidden.io": null,
            },
            tags: [],
            volume: 100,
          },
          {
            completed: true,
            id: "kw_hidden_only",
            keyword: "hidden competitor only",
            quality: {
              "example.com": { evidence: "known_absent", freshness: "fresh", reason: null },
            },
            ranked: true,
            ranks: {
              "example.com": null,
              "c1.io": null,
              "c2.io": null,
              "c3.io": null,
              "hidden.io": 2,
            },
            tags: [],
            volume: 100,
          },
          {
            completed: true,
            id: "kw_confirmed",
            keyword: "confirmed missing",
            quality: {
              "example.com": { evidence: "known_absent", freshness: "fresh", reason: null },
            },
            ranked: true,
            ranks: {
              "example.com": null,
              "c1.io": 5,
              "c2.io": null,
              "c3.io": null,
              "hidden.io": null,
            },
            tags: [],
            volume: 100,
          },
        ],
        tags: [],
        trackedKeywordCount: 3,
      } satisfies CompetitorMarketData,
      emptyCompetitorFilter,
    );
    const onExport = vi.fn();
    render(<HeadToHeadTable market={market} onExport={onExport} projectRef="prj_demo" />);

    fireEvent.click(screen.getByRole("button", { name: "Missing rank (2)" }));
    expect(screen.getByRole("link", { name: "confirmed missing" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "hidden competitor only" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "unproven missing" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(onExport).toHaveBeenCalledWith([
      expect.objectContaining({ id: "kw_confirmed" }),
      expect.objectContaining({ id: "kw_hidden_only" }),
    ]);
  });

  it("updates browser URL via replaceState when changing gap preset or search", () => {
    const replaceSpy = vi.spyOn(window.history, "replaceState");
    const columns = [
      { domain: "example.com", kind: "You" as const, label: "You" },
      { domain: "c1.io", id: "cmp_1", kind: "Managed" as const, label: "C1" },
    ];
    const market = buildCompetitorMarket(
      {
        allColumns: columns,
        competitorCount: 1,
        device: "desktop",
        engine: "google",
        key: "location_us::desktop::google",
        languageLabel: "English",
        location: "United States",
        locationId: "location_us",
        locationKind: "country",
        observations: [
          {
            checkedAt: "2026-12-10T10:00:00.000Z",
            completed: true,
            id: "kw_1",
            keyword: "seo tool",
            quality: {
              "example.com": { evidence: "known_absent", freshness: "fresh", reason: null },
            },
            ranked: true,
            ranks: { "example.com": null, "c1.io": 2 },
            tags: [],
            volume: 500,
          },
        ],
        tags: [],
        trackedKeywordCount: 1,
      } satisfies CompetitorMarketData,
      emptyCompetitorFilter,
    );

    window.history.replaceState(null, "", "/app/prj_demo/competitors?tab=gap&view=");
    replaceSpy.mockClear();
    render(<HeadToHeadTable market={market} onExport={vi.fn()} projectRef="prj_demo" />);

    fireEvent.click(screen.getByRole("button", { name: "Missing rank (1)" }));
    expect(replaceSpy).toHaveBeenCalledWith(
      null,
      "",
      "/app/prj_demo/competitors?tab=gap&view=&outcome=missing",
    );

    fireEvent.change(screen.getByRole("searchbox", { name: "Search keywords..." }), {
      target: { value: "seo" },
    });
    expect(replaceSpy).toHaveBeenLastCalledWith(
      null,
      "",
      "/app/prj_demo/competitors?tab=gap&view=&outcome=missing&q=seo",
    );
    expect(screen.getByRole("link", { name: "seo tool" })).toHaveAttribute(
      "href",
      "/app/prj_demo/rank-tracker/kw_1",
    );
    replaceSpy.mockRestore();
  });
});
