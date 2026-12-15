import { notFound } from "@/tests/next-navigation";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CompetitorsPage from "./page";

const mocks = vi.hoisted(() => ({
  getCompetitorDiscoveryData: vi.fn(),
  getCompetitorSetForWorkspace: vi.fn(),
  getCompetitorsView: vi.fn(),
  getProjectMarkets: vi.fn(),
  getQueryActor: vi.fn(),
  personalContext: vi.fn(),
  listWorkspaces: vi.fn(),
  resolveProjectAccess: vi.fn(),
}));

vi.mock("@/lib/capacity/client-actions", () => ({ addKeywords: vi.fn() }));
vi.mock("@/components/competitors/CompetitorsWorkspace", () => ({
  CompetitorsWorkspace: ({
    activeTab,
    view,
  }: {
    activeTab?: string;
    view: { managedCompetitors: { label: string }[] };
  }) => (
    <div data-tab={activeTab}>
      <span>No tracked keywords</span>
      {view.managedCompetitors.map((competitor) => (
        <span key={competitor.label}>{competitor.label}</span>
      ))}
    </div>
  ),
}));
vi.mock("@/components/competitors/CompetitorsMessagesBoundary", () => ({
  CompetitorsMessagesBoundary: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="competitors-messages">{children}</div>
  ),
}));
vi.mock("@/lib/queries/_auth", () => ({
  getQueryActor: mocks.getQueryActor,
  resolveProjectAccess: mocks.resolveProjectAccess,
}));
vi.mock("@/lib/queries/competitors", () => ({ getCompetitorsView: mocks.getCompetitorsView }));
vi.mock("@/lib/queries/competitor-discovery", () => ({
  getCompetitorDiscoveryData: mocks.getCompetitorDiscoveryData,
  getCompetitorSetForWorkspace: mocks.getCompetitorSetForWorkspace,
}));
vi.mock("@/lib/competitors/discovery-market", () => ({
  readCachedOrganicCompetitors: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/queries/project-markets", () => ({
  getProjectMarkets: mocks.getProjectMarkets,
}));
vi.mock("@/lib/queries/competitor-personal-context", () => ({
  loadCompetitorPersonalContext: mocks.personalContext,
}));
vi.mock("@/lib/actions/keyword", () => ({ addKeywords: vi.fn() }));
vi.mock("@/lib/actions/saved-views", () => ({
  createSavedView: vi.fn(),
  deleteSavedView: vi.fn(),
}));
vi.mock("@/lib/queries/workspaces", () => ({ listWorkspaces: mocks.listWorkspaces }));
describe("CompetitorsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notFound.mockImplementation(() => {
      throw new Error("NEXT_NOT_FOUND");
    });
    mocks.resolveProjectAccess.mockResolvedValue({
      mode: "member",
      projectId: "project_1",
      publicId: "prj_abcdefghijklmnopqrstuvwx",
    });
    mocks.getQueryActor.mockResolvedValue({ id: "actor-1" });
    mocks.getCompetitorDiscoveryData.mockResolvedValue({
      context: {
        catalogScopes: [],
        defaultScope: null,
        providerAvailable: true,
        trackedScopes: [],
      },
      suggestionEvidence: [],
    });
    mocks.getCompetitorSetForWorkspace.mockResolvedValue({ competitors: [], markets: [] });
    mocks.personalContext.mockResolvedValue({
      activeView: null,
      unavailable: false,
      personal: {
        views: [],
        preference: { revision: 0, defaultTarget: { kind: "preset", presetId: "general" } },
        scopeKey: "owned",
      },
    });
    mocks.getProjectMarkets.mockResolvedValue({
      markets: [],
      maxMarkets: 5,
      monthlyCostCents: 0,
      perMarketChecks: 0,
      projectId: "prj_abcdefghijklmnopqrstuvwx",
    });

    mocks.listWorkspaces.mockResolvedValue([
      {
        domain: "example.com",
        id: "prj_abcdefghijklmnopqrstuvwx",
        keywordCount: 0,
        name: "Example",
        plan: "free",
        publicId: "prj_abcdefghijklmnopqrstuvwx",
        role: "owner",
      },
    ]);
  });

  it("keeps managed competitors visible when no keywords are tracked", async () => {
    mocks.getCompetitorsView.mockResolvedValue({
      managedCompetitors: [
        {
          domain: "competitor.example.com",
          id: "competitor_1",
          initials: "CE",
          label: "Competitor",
        },
      ],
      market: null,
      markets: [],
      projectId: "prj_abcdefghijklmnopqrstuvwx",
      scope: null,
      suggestions: [],
    });

    render(
      await CompetitorsPage({
        params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
      }),
    );

    expect(mocks.getCompetitorsView).toHaveBeenCalledWith(
      "prj_abcdefghijklmnopqrstuvwx",
      undefined,
      null,
    );
    expect(screen.getByText("No tracked keywords")).toBeInTheDocument();
    expect(screen.getByText(/Competitor/)).toBeInTheDocument();
    expect(screen.getByTestId("competitors-messages")).toBeInTheDocument();
    expect(screen.queryByText("No competitors yet")).not.toBeInTheDocument();
  });

  it("renders Competitors directly without requiring an experimental flag and loads discovery tab data", async () => {
    mocks.getCompetitorsView.mockResolvedValue({
      managedCompetitors: [],
      market: null,
      markets: [],
      projectId: "prj_abcdefghijklmnopqrstuvwx",
      scope: null,
      suggestions: [],
    });

    render(
      await CompetitorsPage({
        params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
      }),
    );

    expect(screen.queryByTestId("competitors-disabled")).not.toBeInTheDocument();
    expect(screen.getByTestId("competitors-messages")).toBeInTheDocument();
    expect(mocks.getCompetitorsView).toHaveBeenCalledWith(
      "prj_abcdefghijklmnopqrstuvwx",
      undefined,
      null,
    );
    expect(mocks.getCompetitorDiscoveryData).toHaveBeenCalledWith(
      "prj_abcdefghijklmnopqrstuvwx",
      undefined,
      undefined,
    );
  });

  it("selects a personal competitor default with the canonical saved scope", async () => {
    const scope = { device: "mobile", engine: "google", locationId: "krakow" };
    mocks.personalContext.mockResolvedValue({
      activeView: {
        id: "viw_abcdefghijklmnopqrstuvwx",
        config: { scope, filters: { excludedKeywordIds: [], position: "top3", tag: null } },
      },
      unavailable: false,
      personal: { views: [], scopeKey: "owned" },
    });
    await CompetitorsPage({ params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }) });
    expect(mocks.getCompetitorsView).toHaveBeenCalledWith(
      "prj_abcdefghijklmnopqrstuvwx",
      scope,
      null,
    );
  });

  it("does not widen an inaccessible personal view to the default market", async () => {
    mocks.personalContext.mockResolvedValue({
      activeView: null,
      unavailable: true,
      personal: { views: [], scopeKey: "owned" },
    });
    await CompetitorsPage({
      params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
      searchParams: Promise.resolve({ view: "viw_bbcdefghijklmnopqrstuvwx" }),
    });
    expect(mocks.getCompetitorsView).toHaveBeenCalledWith(
      "prj_abcdefghijklmnopqrstuvwx",
      null,
      null,
    );
  });
});
