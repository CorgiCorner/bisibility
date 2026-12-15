import { renderWithCompetitorsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { canProjectAction } from "@/lib/auth/capabilities";
import { buildCompetitorMarket } from "@/lib/competitors/competitor-market-model";
import type { CompetitorMarketData, CompetitorsViewModel } from "@/lib/competitors/types";
import type { Role } from "@/lib/generated/prisma/client";
import { generalPreference } from "@/lib/project-surface-preferences/model";
import { canonicalViewFixture, viewProjectId } from "@/lib/saved-views/view-test-fixture";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CompetitorsWorkspace } from "./CompetitorsWorkspace";

vi.mock("@/components/competitors/AddCompetitorDrawer", () => ({
  AddCompetitorDrawer: () => null,
}));
vi.mock("@/components/competitors/HeadToHeadTable", () => ({
  HeadToHeadTable: () => null,
}));
vi.mock("@/components/competitors/ShareOfVoiceCard", () => ({
  ShareOfVoiceCard: () => null,
}));

const marketData = {
  allColumns: [
    { domain: "example.com", kind: "You", label: "example.com" },
    { domain: "example.net", id: "competitor_1", kind: "Managed", label: "Example" },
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
      id: "kw_1",
      keyword: "rank tracker",
      ranked: true,
      ranks: { "example.com": 4, "example.net": 6 },
      tags: [],
      volume: 1_000,
    },
  ],
  tags: [],
  trackedKeywordCount: 1,
} satisfies CompetitorMarketData;

describe("CompetitorsWorkspace", () => {
  it("defaults to discovery when no competitors exist and keeps overview empty state accessible", () => {
    const emptyView = {
      managedCompetitors: [],
      market: null,
      markets: [],
      projectId: "project_1",
      scope: null,
      suggestions: [],
    };
    const { rerender } = render(
      <CompetitorsWorkspace
        activeViewId={null}
        canCreate
        canDelete
        canUpdate
        deletableSavedViewIds={[]}
        initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
        projectRef="prj_1"
        savedViews={[]}
        view={emptyView}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: /discover your organic search competitors/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/app/prj_1/competitors?tab=overview",
    );

    rerender(
      <CompetitorsWorkspace
        activeTab="overview"
        activeViewId={null}
        canCreate
        canDelete
        canUpdate
        deletableSavedViewIds={[]}
        initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
        projectRef="prj_1"
        savedViews={[]}
        view={emptyView}
      />,
    );

    const heading = screen.getByRole("heading", { level: 3, name: "No competitors yet" });
    expect(heading.parentElement).toHaveClass("rounded-card", "border", "bg-bg-elev");
    expect(heading.parentElement?.querySelector('[data-module-mark="soft"]')).not.toBeNull();
    expect(screen.getByText(/add at least one competitor/i)).toBeInTheDocument();
    expect(screen.queryByText(/managed/i)).not.toBeInTheDocument();
  });

  it("uses the same small button size for export and add competitor", () => {
    const market = buildCompetitorMarket(marketData, {
      excludedKeywordIds: [],
      position: "all",
      tag: null,
    });
    const option = {
      canonicalKey: "country:us",
      checkedKeywordCount: 1,
      cityName: null,
      countryCode: "US",
      device: "desktop",
      engine: "google",
      hl: "en",
      key: market.key,
      keywordCount: 1,
      languageLabel: "English",
      location: "United States",
      locationId: "location_us",
      locationKind: "country",
      regionName: null,
    } as const;
    const view = {
      managedCompetitors: [
        { domain: "example.net", id: "competitor_1", initials: "EN", label: "Example" },
      ],
      market,
      markets: [option],
      projectId: "project_1",
      scope: { device: "desktop", engine: "google", locationId: "location_us" },
      suggestions: [],
    } satisfies CompetitorsViewModel;

    render(
      <CompetitorsWorkspace
        activeViewId={null}
        addKeywordsAction={vi.fn()}
        canCreate
        canDelete
        canUpdate
        deletableSavedViewIds={[]}
        initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
        projectRef="prj_1"
        savedViews={[]}
        view={view}
      />,
    );

    expect(screen.getByRole("button", { name: "Export" })).toHaveAttribute(
      "data-size",
      expect.stringMatching(/^(xs|sm)$/),
    );
    expect(screen.getByRole("button", { name: "Add competitor" })).toHaveAttribute(
      "data-size",
      expect.stringMatching(/^(xs|sm)$/),
    );
    expect(screen.queryByLabelText("Search engine")).not.toBeInTheDocument();
  });

  it("does not render a search engine control in the untracked-market state", () => {
    const option = {
      canonicalKey: "country:us",
      checkedKeywordCount: 1,
      cityName: null,
      countryCode: "US",
      device: "desktop",
      engine: "google",
      hl: "en",
      key: "location_us::desktop::google",
      keywordCount: 1,
      languageLabel: "English",
      location: "United States",
      locationId: "location_us",
      locationKind: "country",
      regionName: null,
    } as const;

    render(
      <CompetitorsWorkspace
        activeViewId={null}
        canCreate
        canDelete
        canUpdate
        deletableSavedViewIds={[]}
        initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
        projectRef="prj_1"
        savedViews={[]}
        view={{
          managedCompetitors: [
            { domain: "example.net", id: "competitor_1", initials: "EN", label: "Example" },
          ],
          market: null,
          markets: [option],
          projectId: "project_1",
          scope: { device: "desktop", engine: "google", locationId: "location_us" },
          suggestions: [],
        }}
      />,
    );

    expect(screen.queryByLabelText("Search engine")).not.toBeInTheDocument();
    expect(screen.queryByText(/Google/)).not.toBeInTheDocument();
  });

  it.each(["viewer", "auditor", "member", "admin", "owner"] satisfies Role[])(
    "renders competitor creation for the %s role at the create threshold",
    (role) => {
      const canCreate = canProjectAction(role, "create", "competitor");
      render(
        <CompetitorsWorkspace
          activeViewId={null}
          canCreate={canCreate}
          canDelete={canProjectAction(role, "delete", "competitor")}
          canUpdate={canProjectAction(role, "update", "competitor")}
          deletableSavedViewIds={[]}
          initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
          projectRef="prj_1"
          savedViews={[]}
          view={{
            managedCompetitors: [],
            market: null,
            markets: [],
            projectId: "project_1",
            scope: null,
            suggestions: [],
          }}
        />,
      );

      expect(Boolean(screen.queryByRole("button", { name: "Add competitor" }))).toBe(canCreate);
    },
  );
});

it("discards a changed personal scope with exactly one canonical navigation", () => {
  const market = buildCompetitorMarket(marketData, {
    excludedKeywordIds: [],
    position: "all",
    tag: null,
  });
  const scope = {
    device: "desktop" as const,
    engine: "google" as const,
    locationId: "location_us",
  };
  const personalView = {
    ...canonicalViewFixture(),
    surface: "competitors" as const,
    config: {
      version: 1 as const,
      surface: "competitors" as const,
      scope: { ...scope, device: "mobile" as const },
      filters: { excludedKeywordIds: [], position: "all" as const, tag: null },
    },
  };
  render(
    <CompetitorsWorkspace
      activeViewId={personalView.id}
      canCreate={false}
      canDelete={false}
      canUpdate={false}
      deletableSavedViewIds={[]}
      initialFilter={personalView.config.filters}
      projectRef={viewProjectId}
      savedViews={[]}
      personalViews={{
        views: [personalView],
        preference: generalPreference(viewProjectId, "competitors"),
        presentation: null,
        scopeKey: "viewer-scope",
        privateCreation: { canCreatePrivate: true, reason: null },
      }}
      view={{
        managedCompetitors: [
          { domain: "example.net", id: "competitor_1", initials: "EN", label: "Example" },
        ],
        market,
        markets: [
          {
            ...market,
            canonicalKey: "country:us",
            checkedKeywordCount: 1,
            keywordCount: 1,
            cityName: null,
            countryCode: "US",
            hl: "en",
            regionName: null,
          },
        ],
        projectId: viewProjectId,
        scope,
        suggestions: [],
      }}
    />,
  );
  routerMock.push.mockClear();
  fireEvent.click(screen.getByRole("button", { name: personalView.name }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Discard changes" }));
  expect(routerMock.push).toHaveBeenCalledTimes(1);
  expect(routerMock.push).toHaveBeenCalledWith(expect.stringContaining(`?view=${personalView.id}`));
});

it("renders Tracked tab for members without delete permission and read-only for viewers", () => {
  const competitorSet = {
    competitors: [
      {
        aliases: ["Rival Brand"],
        createdAt: new Date("2026-09-01T00:00:00.000Z"),
        domain: "example.net",
        evidence: null,
        overrides: [],
        publicId: "cmp_abcdefghijklmnopqrstuvwx",
        scopePolicy: "all_markets" as const,
        source: "manual" as const,
      },
    ],
    markets: [],
  };
  const view: CompetitorsViewModel = {
    managedCompetitors: [
      {
        domain: "example.net",
        id: "cmp_abcdefghijklmnopqrstuvwx",
        initials: "EN",
        label: "Example",
      },
    ],
    market: null,
    markets: [],
    projectId: "project_1",
    scope: null,
    suggestions: [],
  };

  const { rerender } = render(
    <CompetitorsWorkspace
      activeTab="tracked"
      activeViewId={null}
      addManualCompetitorAction={vi.fn()}
      canCreate
      canDelete={false}
      canUpdate
      competitorSet={competitorSet}
      deletableSavedViewIds={[]}
      initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
      projectRef="prj_1"
      replaceMarketsAction={vi.fn()}
      savedViews={[]}
      updateCompetitorAction={vi.fn()}
      view={view}
    />,
  );

  expect(screen.getByRole("link", { name: "example.net" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Actions for example.net" })).toBeVisible();

  rerender(
    <CompetitorsWorkspace
      activeTab="tracked"
      activeViewId={null}
      canCreate={false}
      canDelete={false}
      canUpdate={false}
      competitorSet={competitorSet}
      deletableSavedViewIds={[]}
      initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
      projectRef="prj_1"
      savedViews={[]}
      view={view}
    />,
  );

  expect(screen.getByRole("link", { name: "example.net" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Add competitor" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Actions for example.net" }));
  expect(screen.getByRole("menuitem", { name: "Inspect Domain Overview" })).toBeVisible();
  expect(screen.queryByRole("menuitem", { name: "Edit" })).not.toBeInTheDocument();
  expect(screen.queryByRole("menuitem", { name: "Remove" })).not.toBeInTheDocument();
});

it("preserves explicit empty ?view= across tabs and does not force implicit defaults into tab URLs", () => {
  const baseView: CompetitorsViewModel = {
    managedCompetitors: [{ domain: "example.net", id: "cmp_1", initials: "EN", label: "Example" }],
    market: null,
    markets: [],
    projectId: "project_1",
    scope: null,
    suggestions: [{ domain: "rival-a.com", initials: "RA", overlap: 4 }],
  };

  const { rerender } = render(
    <CompetitorsWorkspace
      activeTab="overview"
      activeViewId={null}
      canCreate
      canDelete
      canUpdate
      deletableSavedViewIds={[]}
      explicitViewParam=""
      initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
      projectRef="prj_1"
      savedViews={[]}
      view={baseView}
    />,
  );
  expect(screen.getByRole("link", { name: /Keyword gap/i })).toHaveAttribute(
    "href",
    "/app/prj_1/competitors?tab=gap&view=",
  );

  rerender(
    <CompetitorsWorkspace
      activeTab="overview"
      activeViewId="sv_default"
      canCreate
      canDelete
      canUpdate
      deletableSavedViewIds={[]}
      explicitViewParam={null}
      initialFilter={{ excludedKeywordIds: [], position: "all", tag: null }}
      projectRef="prj_1"
      savedViews={[]}
      view={baseView}
    />,
  );
  expect(screen.getByRole("link", { name: /Keyword gap/i })).toHaveAttribute(
    "href",
    "/app/prj_1/competitors?tab=gap",
  );
});
