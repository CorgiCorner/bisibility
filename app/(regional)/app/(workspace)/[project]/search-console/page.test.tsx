import { act, render, screen } from "@testing-library/react";
import { startTransition, use } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SearchInsightsPage from "./page";

vi.mock("@/lib/capacity/client-actions", () => ({ addKeywordsMatrix: mocks.addKeywords }));
vi.mock("./PageIndexingSection", () => ({
  SearchConsoleNavigation: () => <nav data-testid="search-console-tabs" />,
  PageIndexingView: ({ tab }: { tab?: string }) => (
    <div data-testid={tab === "sitemaps" ? "search-console-sitemaps" : "page-indexing"} />
  ),
}));

const mocks = vi.hoisted(() => ({
  addKeywords: vi.fn(),
  bandList: vi.fn(),
  bodySkeleton: vi.fn(),
  bodySection: vi.fn(),
  cancelSelection: vi.fn(),
  completeSelection: vi.fn(),
  context: vi.fn(),
  costContext: vi.fn(),
  compareIdentity: vi.fn(),
  createTranslator: vi.fn(),
  dailyClicks: vi.fn(),
  defaultMarket: vi.fn(),
  deploymentConfig: vi.fn(),
  disconnectConnection: vi.fn(),
  exportAction: vi.fn(),
  firstView: vi.fn(),
  loadProperties: vi.fn(),
  loadMessages: vi.fn(),
  loadRows: vi.fn(),
  loadTrackDialog: vi.fn(),
  liveness: vi.fn(),
  resolveRegionalDocumentLocale: vi.fn(),
  markets: vi.fn(),
  noData: vi.fn(),
  noProperty: vi.fn(),
  oauth: vi.fn(),
  overlapList: vi.fn(),
  pageDetail: vi.fn(),
  queryDetail: vi.fn(),
  readBody: false,
  readable: vi.fn(),
  resolve: vi.fn(),
  scope: vi.fn(),
  syncPlan: vi.fn(),
  selectProperty: vi.fn(),
  signals: vi.fn(),
  sync: vi.fn(),
  pauseImport: vi.fn(),
  resumeImport: vi.fn(),
  retryImport: vi.fn(),
  trustSection: vi.fn(),
  workspace: vi.fn(),
}));

vi.mock("@/components/search-insights/SearchInsightsEmptyStates", () => ({
  SearchInsightsNoDataState: (props: unknown) => {
    mocks.noData(props);
    return <div data-testid="no-data" />;
  },
  SearchInsightsNoPropertyState: (props: unknown) => {
    mocks.noProperty(props);
    return <div data-testid="no-property" />;
  },
}));
vi.mock("@/components/search-insights/SearchInsightsLoadingSkeletons", () => ({
  SearchConsoleTabsLoading: () => <div data-testid="tabs-skeleton" />,
  SearchInsightsBodyLoading: (props: {
    ariaLabel: string;
    ga4Card?: unknown;
    kpiCount?: number;
    pagesVariant?: string;
    projectId?: string;
    queryEmptyReason?: string;
    queryRows?: number;
    showClicksChart?: boolean;
    showConversionsCard?: boolean;
    showHiddenSessionsNote?: boolean;
    showPagesLens?: boolean;
  }) => {
    mocks.bodySkeleton(props);
    return <div data-testid="body-skeleton" />;
  },
  SearchInsightsTrustStripLoading: () => <div data-testid="strip-skeleton" />,
}));
vi.mock("@/components/search-insights/SearchInsightsWorkspace", () => ({
  SearchInsightsWorkspace: (props: {
    children?: React.ReactNode;
    trustStrip?: React.ReactNode;
  }) => {
    mocks.workspace(props);
    return (
      <div data-testid="search-insights-workspace">
        {props.trustStrip}
        {props.children}
      </div>
    );
  },
}));
vi.mock("@/components/shell/PageContent", () => ({
  PageContent: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("./SearchInsightsSections", () => ({
  SearchInsightsClicksChartSection: () => <div data-testid="clicks-chart-section" />,
  SearchInsightsBodySection: (props: unknown) => {
    mocks.bodySection(props);
    return (
      <div data-testid="body-section">
        {mocks.readBody ? use((props as { view: Promise<string> }).view) : null}
      </div>
    );
  },
  SearchInsightsTrustStripSection: (props: unknown) => {
    mocks.trustSection(props);
    return <div data-testid="trust-section" />;
  },
  SearchInsightsNoDataSection: (props: unknown) => {
    mocks.noData(props);
    if (mocks.readBody) use((props as { status: Promise<unknown> }).status);
    return <div data-testid="no-data" />;
  },
}));
vi.mock("@/lib/actions/providers", () => ({
  cancelGooglePropertySelection: mocks.cancelSelection,
  completeGooglePropertySelection: mocks.completeSelection,
  disconnectGoogleSearchConsole: mocks.disconnectConnection,
}));
vi.mock("@/i18n/document-locale.server", () => ({
  resolveRegionalDocumentLocale: mocks.resolveRegionalDocumentLocale,
}));
vi.mock("@/i18n/catalog-loader.server", () => ({ loadCoreMessages: mocks.loadMessages }));
vi.mock("@/i18n/translator.server", () => ({ createIntlTranslator: mocks.createTranslator }));
vi.mock("@/lib/actions/search-insights", () => ({
  exportSearchInsightsCsv: mocks.exportAction,
  loadSearchInsightsProperties: mocks.loadProperties,
  selectSearchInsightsProperty: mocks.selectProperty,
  pauseSearchInsightsImport: mocks.pauseImport,
  resumeSearchInsightsImport: mocks.resumeImport,
  retrySearchInsightsImport: mocks.retryImport,
  syncSearchInsightsNow: mocks.sync,
}));
vi.mock("@/lib/actions/search-insights-drawers", () => ({
  loadSearchInsightsBandList: mocks.bandList,
  loadSearchInsightsOverlapList: mocks.overlapList,
  loadSearchInsightsPageDetail: mocks.pageDetail,
  loadSearchInsightsQueryDetail: mocks.queryDetail,
  loadSearchInsightsTrackDialog: mocks.loadTrackDialog,
}));
vi.mock("@/lib/actions/search-insights-rows", () => ({ loadSearchInsightsRows: mocks.loadRows }));
vi.mock("@/lib/actions/keyword", () => ({ addKeywordsMatrix: mocks.addKeywords }));
vi.mock("@/lib/queries/_auth", () => ({
  requireReadableProject: mocks.readable,
  resolveProjectAccess: mocks.resolve,
}));
vi.mock("@/lib/settings/search-sync-metrics", () => ({
  loadSearchSyncPreflightPlan: mocks.syncPlan,
}));
vi.mock("@/lib/ops/liveness", () => ({ getWorkerLivenessDetails: mocks.liveness }));
vi.mock("@/lib/ops/worker-temporal-identity", () => ({
  compareWorkerTemporalIdentity: mocks.compareIdentity,
}));
vi.mock("@/lib/temporal/deployment-config", () => ({
  temporalDeploymentConfig: mocks.deploymentConfig,
}));
vi.mock("@/lib/queries/cost-calculator", () => ({ getProjectCostContext: mocks.costContext }));
vi.mock("@/lib/queries/keywords", () => ({ getKeywordDefaultMarket: mocks.defaultMarket }));
vi.mock("@/lib/queries/project-markets", () => ({ getProjectMarkets: mocks.markets }));
vi.mock("@/lib/search-insights/queries/context", () => ({
  getSearchInsightsContext: mocks.context,
  loadSearchInsightsScope: mocks.scope,
}));
vi.mock("@/lib/search-insights/queries/first-view", () => ({
  getSearchInsightsFirstView: mocks.firstView,
  getSearchInsightsFirstViewSignals: mocks.signals,
}));
vi.mock("@/lib/search-insights/queries/daily-clicks", () => ({
  getSearchInsightsDailyClicks: mocks.dailyClicks,
}));
vi.mock("@/lib/search-insights/queries/oauth-return", () => ({
  resolveSearchInsightsOauthReturn: mocks.oauth,
}));

const scope = {
  period: { id: "28" },
  projectId: "internal_1",
  property: "sc-domain:example.com",
  window: {
    current: { end: "2026-07-08", start: "2026-06-11" },
    previous: { end: "2026-06-10", start: "2026-05-14" },
  },
};

const connected = {
  connection: {
    property: {
      displayName: "example.com",
      kind: "domain",
      kindLabel: "domain",
      value: "sc-domain:example.com",
    },
    status: "connected",
  },
  counts: { queries: 1284 },
  importState: { newestFinalizedDate: "2026-07-08" },
  period: { days: 28, id: "28", label: "28 finalized days", sub: "vs previous 28" },
  window: {
    current: { end: "2026-07-08", start: "2026-06-11" },
    previous: { end: "2026-06-10", start: "2026-05-14" },
  },
  yoy: { monthsImported: 9, required: 13 },
};

async function renderPage(query: Record<string, string | string[] | undefined> = {}) {
  return render(
    await SearchInsightsPage({
      params: Promise.resolve({ project: "prj_1" }),
      searchParams: Promise.resolve(query),
    }),
  );
}

/**
 * Run `body` with an unhandled-rejection listener attached and return whatever Node reported.
 * Node raises the event only after the microtask queue drains, so two macrotask turns pass
 * before the listener is removed; without them the assertion would pass against unfixed code.
 */
async function collectUnhandledRejections(body: () => Promise<void>) {
  const seen: unknown[] = [];
  const listener = (reason: unknown) => seen.push(reason);
  process.on("unhandledRejection", listener);
  try {
    await body();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    process.off("unhandledRejection", listener);
  }
  return seen;
}

async function paintBefore(pendingRead: ReturnType<typeof vi.fn>) {
  pendingRead.mockReturnValue(new Promise(() => undefined));
  return Promise.race([
    renderPage().then(() => "painted" as const),
    new Promise<"blocked">((resolve) => setTimeout(() => resolve("blocked"), 100)),
  ]);
}

describe("SearchInsightsPage", () => {
  beforeEach(() => {
    mocks.syncPlan.mockResolvedValue({ daysTotal: 488, pace: "normal", retentionMonths: 16 });
    vi.clearAllMocks();
    mocks.readBody = false;
    mocks.resolveRegionalDocumentLocale.mockResolvedValue({ locale: "en", timeZone: "UTC" });
    mocks.loadMessages.mockResolvedValue({ projectSearchInsights: { copy: {} } });
    mocks.createTranslator.mockReturnValue((key: string) =>
      key.endsWith("searchInsightsPageLoading")
        ? "Search Console page loading"
        : "Search Console data loading",
    );
    mocks.resolve.mockResolvedValue({ publicId: "prj_1" });
    mocks.scope.mockResolvedValue(scope);
    mocks.context.mockResolvedValue(connected);
    mocks.oauth.mockResolvedValue({ error: null, provider: null, setup: null });
    mocks.dailyClicks.mockReturnValue(Promise.resolve({ markers: [], points: [] }));
    mocks.firstView.mockReturnValue(Promise.resolve({}));
    mocks.signals.mockReturnValue(Promise.resolve({ bandCount: 34, overlapCount: 12 }));
    mocks.readable.mockResolvedValue({ actor: { memberships: [] }, project: { id: "internal_1" } });
    mocks.liveness.mockResolvedValue({
      alertDeliveryTaskQueue: "alert-deliveries",
      namespace: "default",
      status: "ok",
      taskQueue: "rank-checks",
    });
    mocks.deploymentConfig.mockReturnValue({
      alertDeliveryTaskQueue: "alert-deliveries",
      namespace: "default",
      taskQueue: "rank-checks",
    });
    mocks.compareIdentity.mockReturnValue({
      detail:
        "app: default / rank-checks / alert-deliveries · worker: default / rank-checks / alert-deliveries",
      status: "match",
    });
    mocks.markets.mockResolvedValue({ markets: [], maxMarkets: 5 });
    mocks.defaultMarket.mockResolvedValue({ device: "desktop", locationKey: "us-en" });
    mocks.costContext.mockResolvedValue({ costPerCheckCents: null, depth: 100 });
  });

  it("loads the Page indexing boundary without starting Performance reads", async () => {
    await renderPage({ tab: "page-indexing", period: "90" });
    expect(screen.getByTestId("page-indexing")).toBeInTheDocument();
    expect(mocks.scope).not.toHaveBeenCalled();
    expect(mocks.dailyClicks).not.toHaveBeenCalled();
    expect(mocks.firstView).not.toHaveBeenCalled();
    expect(mocks.signals).not.toHaveBeenCalled();
    expect(mocks.syncPlan).not.toHaveBeenCalled();
  });

  it("loads the Sitemaps boundary without starting Performance reads", async () => {
    await renderPage({ tab: "sitemaps", period: "90" });
    expect(screen.getByTestId("search-console-sitemaps")).toBeInTheDocument();
    expect(screen.queryByTestId("page-indexing")).not.toBeInTheDocument();
    expect(mocks.scope).not.toHaveBeenCalled();
    expect(mocks.dailyClicks).not.toHaveBeenCalled();
    expect(mocks.firstView).not.toHaveBeenCalled();
  });

  it.each([undefined, "unknown"])("keeps Performance as the default for %s", async (tab) => {
    await renderPage({ tab });
    expect(mocks.firstView).toHaveBeenCalledTimes(1);
    expect(mocks.workspace).toHaveBeenCalled();
    expect(screen.queryByTestId("page-indexing")).not.toBeInTheDocument();
  });

  it("hands the drawer stack its actions and the Rank Tracker write it may offer", async () => {
    await act(async () => {
      await renderPage();
    });

    expect(mocks.workspace).toHaveBeenCalledWith(
      expect.objectContaining({
        drawers: expect.objectContaining({
          addKeywordsAction: mocks.addKeywords,
          loadBandListAction: mocks.bandList,
          loadOverlapListAction: mocks.overlapList,
          loadPageDetailAction: mocks.pageDetail,
          loadQueryDetailAction: mocks.queryDetail,
          loadTrackDialogAction: mocks.loadTrackDialog,
          period: "28",
          property: "sc-domain:example.com",
          projectId: "prj_1",
        }),
      }),
    );
  });

  it("does not read the Track dialog payload during the initial render", async () => {
    await renderPage();

    expect(mocks.markets).not.toHaveBeenCalled();
    expect(mocks.defaultMarket).not.toHaveBeenCalled();
    expect(mocks.costContext).not.toHaveBeenCalled();
  });

  it("shows streamed skeletons for a new period instead of retaining the previous period", async () => {
    mocks.firstView.mockReturnValue(Promise.resolve("28-day data"));
    // The section test double below reads the same deferred view as the streamed server section.
    mocks.readBody = true;
    let rendered!: ReturnType<typeof render>;
    await act(async () => {
      rendered = await renderPage();
    });
    expect(await screen.findByText("28-day data")).toBeVisible();
    let completeView = (_value: string) => {};
    mocks.firstView.mockReturnValue(
      new Promise<string>((resolve) => {
        completeView = resolve;
      }),
    );
    mocks.context.mockResolvedValue({
      ...connected,
      period: { ...connected.period, days: 90, id: "90", label: "90 finalized days" },
    });
    const nextPage = await SearchInsightsPage({
      params: Promise.resolve({ project: "prj_1" }),
      searchParams: Promise.resolve({ period: "90" }),
    });
    await act(async () => startTransition(() => rendered.rerender(nextPage)));
    expect(await screen.findByTestId("body-skeleton")).toBeVisible();
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { kind: "none" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });
    expect(screen.queryByText("28-day data")).not.toBeInTheDocument();
    await act(async () => completeView("90-day data"));
    expect(await screen.findByText("90-day data")).toBeVisible();
  });

  it("passes localized labels into the streamed Suspense fallback", async () => {
    mocks.readBody = true;
    mocks.resolveRegionalDocumentLocale.mockResolvedValue({ locale: "pl", timeZone: "UTC" });
    mocks.createTranslator.mockReturnValue((key: string) =>
      key.endsWith("searchInsightsPageLoading")
        ? "Ladowanie strony Search Console"
        : "Ladowanie danych Search Console",
    );
    mocks.firstView.mockReturnValue(new Promise(() => undefined));

    await act(async () => {
      await renderPage();
    });

    expect(await screen.findByTestId("body-skeleton")).toBeVisible();
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Ladowanie danych Search Console",
      ga4Card: { kind: "none" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });
  });

  it("gates traffic pagesVariant on GA4 window coverage and forwards KPI and conversion slots", async () => {
    mocks.readBody = true;
    mocks.firstView.mockReturnValue(new Promise(() => undefined));
    const coveredImportState = {
      cursorDate: null,
      earliestTargetDate: "2026-05-14",
      finalizedThroughDate: "2026-07-08",
      state: "completed",
    };

    mocks.context.mockResolvedValue({
      ...connected,
      organicSessions: {
        importState: null,
        keyEventsConfigured: null,
        property: null,
        status: "not_connected",
      },
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { kind: "connect" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });

    mocks.oauth.mockResolvedValueOnce({
      error: "OAuth denied",
      provider: "ga4",
      setup: null,
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { error: "OAuth denied", kind: "oauth-error" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });

    mocks.oauth.mockResolvedValueOnce({
      error: null,
      provider: "ga4",
      setup: { preferredProperty: null, properties: [], provider: "ga4" },
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: {
        error: null,
        failure: null,
        failureClass: undefined,
        hasError: false,
        kind: "oauth-manual",
      },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });

    mocks.oauth.mockResolvedValueOnce({
      error: null,
      provider: "ga4",
      setup: {
        preferredProperty: null,
        properties: [{ label: "Site", value: "properties/1" }],
        provider: "ga4",
      },
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { hasError: false, kind: "oauth-select" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });

    mocks.oauth.mockResolvedValueOnce({
      error: null,
      provider: "ga4",
      setup: {
        preferredProperty: null,
        properties: [],
        provider: "ga4",
        requiresReauth: true,
      },
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { failure: null, kind: "oauth-reauth" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });

    mocks.context.mockResolvedValue({
      ...connected,
      counts: { queries: 0 },
      importState: {
        facts: { readyThrough: { d1: { current: true } } },
        newestFinalizedDate: "2026-07-08",
      },
      organicSessions: {
        importState: null,
        keyEventsConfigured: true,
        property: { displayName: "GA4", id: "properties/1" },
        status: "connected",
      },
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { kind: "none" },
      kpiCount: 6,
      pagesEmptyReason: "noTraffic",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "noTraffic",
      queryRows: 0,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });

    mocks.context.mockResolvedValue({
      ...connected,
      counts: { queries: 3 },
      organicSessions: {
        importState: coveredImportState,
        keyEventsConfigured: true,
        property: { displayName: "GA4", id: "properties/1" },
        status: "connected",
      },
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { kind: "none" },
      kpiCount: 6,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "traffic-key-events",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 3,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: true,
    });

    mocks.context.mockResolvedValue({
      ...connected,
      currentClicks: 0,
      organicSessions: {
        importState: coveredImportState,
        keyEventsConfigured: true,
        property: { displayName: "GA4", id: "properties/1" },
        status: "connected",
      },
    });
    await act(async () => {
      await renderPage();
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { kind: "none" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "traffic-key-events",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: true,
      showPagesLens: true,
    });

    mocks.context.mockResolvedValue({
      ...connected,
      organicSessions: {
        importState: coveredImportState,
        keyEventsConfigured: false,
        property: { displayName: "GA4", id: "properties/1" },
        status: "connected",
      },
    });
    await act(async () => {
      await renderPage({ lens: "traffic" });
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { kind: "none" },
      kpiCount: 6,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "traffic",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: true,
    });

    await act(async () => {
      await renderPage({ lens: "search" });
    });
    expect(mocks.bodySkeleton).toHaveBeenLastCalledWith({
      ariaLabel: "Search Console data loading",
      ga4Card: { kind: "none" },
      kpiCount: 6,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      projectId: "prj_1",
      queryEmptyReason: "waitingForDays",
      queryRows: 10,
      showClicksChart: true,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: true,
    });
  });

  it("guards the project and hands the context and actions to the workspace", async () => {
    await renderPage();

    expect(mocks.resolve).toHaveBeenCalledWith("prj_1");
    expect(mocks.scope).toHaveBeenCalledWith("prj_1", { period: undefined, property: undefined });
    expect(mocks.context).toHaveBeenCalledWith("prj_1", {
      period: undefined,
      property: undefined,
      scope,
    });
    expect(screen.getByTestId("search-insights-workspace")).toBeInTheDocument();
    expect(mocks.workspace).toHaveBeenCalledWith(
      expect.objectContaining({
        completePropertySelectionAction: mocks.completeSelection,
        context: connected,
        exportAction: mocks.exportAction,
        loadPropertiesAction: mocks.loadProperties,
        oauth: { error: null, provider: null, setup: null },
        projectId: "prj_1",
        selectPropertyAction: mocks.selectProperty,
        syncAction: mocks.sync,
      }),
    );
  });

  it("does not await worker liveness before first paint", async () => {
    await expect(paintBefore(mocks.liveness)).resolves.toBe("painted");
  });

  it("does not await signals before first paint", async () => {
    await expect(paintBefore(mocks.signals)).resolves.toBe("painted");
  });

  it("returns the page when the signals read rejects", async () => {
    mocks.signals.mockImplementation(() => Promise.reject(new Error("signals unavailable")));

    await expect(renderPage()).resolves.toBeDefined();
    expect(screen.getByTestId("body-section")).toBeInTheDocument();
  });

  it("passes the read-only archived property contract into the server scope", async () => {
    const archivedScope = { ...scope, property: "sc-domain:archived.example.com" };
    mocks.scope.mockResolvedValue(archivedScope);
    await renderPage({ property: "sc-domain:archived.example.com" });

    expect(mocks.scope).toHaveBeenCalledWith("prj_1", {
      period: undefined,
      property: "sc-domain:archived.example.com",
    });
    expect(mocks.context).toHaveBeenCalledWith("prj_1", {
      period: undefined,
      property: "sc-domain:archived.example.com",
      scope: archivedScope,
    });
    expect(mocks.workspace).toHaveBeenCalledWith(
      expect.objectContaining({
        drawers: expect.objectContaining({ property: "sc-domain:archived.example.com" }),
      }),
    );
    expect(mocks.bodySection).toHaveBeenCalledWith(
      expect.objectContaining({ property: "sc-domain:archived.example.com" }),
    );
  });

  it("starts one view and one signals read from one scope and shares each promise", async () => {
    await renderPage({ period: ["90", "7"] });

    // One scope for the whole render: the authorization, the stored credential and the import
    // row are read once, not once per section.
    expect(mocks.scope).toHaveBeenCalledTimes(1);
    expect(mocks.context).toHaveBeenCalledWith("prj_1", { period: "90", scope });
    expect(mocks.firstView).toHaveBeenCalledWith("prj_1", { period: "90", scope });
    expect(mocks.firstView).toHaveBeenCalledTimes(1);
    expect(mocks.signals).toHaveBeenCalledTimes(1);
    expect(mocks.signals).toHaveBeenCalledWith(scope);
    expect(mocks.dailyClicks).toHaveBeenCalledTimes(1);
    expect(mocks.dailyClicks).toHaveBeenCalledWith({
      projectId: "internal_1",
      property: "sc-domain:example.com",
      window: scope.window,
    });
    // One view promise for both consumers and one signals promise for its only consumer.
    const view = mocks.firstView.mock.results[0]?.value;
    const signals = mocks.signals.mock.results[0]?.value;
    expect(mocks.trustSection).toHaveBeenCalledWith(expect.objectContaining({ view }));
    expect(mocks.bodySection).toHaveBeenCalledWith(
      expect.objectContaining({ loadRowsAction: mocks.loadRows, period: "28", signals, view }),
    );
  });

  // The same mark is applied to the view promise at page.tsx, by symmetry with this one, but no
  // test here covers it: every scenario tried reported no unhandled rejection against UNFIXED
  // code, so any assertion would have been a guard that cannot fail. It is left uncovered and
  // stated rather than guarded by something that only ever passes.
  it("marks the status promise handled when neither of its consumers renders", async () => {
    // Without a property the trust strip and the no-data state are both absent, but the status
    // read is still started.
    const unhandled = await collectUnhandledRejections(async () => {
      mocks.scope.mockResolvedValue({ ...scope, property: null });
      mocks.context.mockResolvedValue({
        ...connected,
        connection: { property: null, status: "not_connected" },
        window: null,
      });
      mocks.liveness.mockRejectedValueOnce(new Error("liveness read failed"));
      await renderPage();
    });

    expect(unhandled).toEqual([]);
  });

  it("passes worker liveness and Temporal identity agreement to the trust strip", async () => {
    const heartbeat = {
      alertDeliveryTaskQueue: "worker-alert-deliveries",
      namespace: "worker-namespace",
      status: "stale" as const,
      taskQueue: "worker-rank-checks",
    };
    const appIdentity = {
      alertDeliveryTaskQueue: "app-alert-deliveries",
      namespace: "app-namespace",
      taskQueue: "app-rank-checks",
    };
    const temporalIdentityComparison = {
      detail:
        "app: app-namespace / app-rank-checks / app-alert-deliveries · worker: worker-namespace / worker-rank-checks / worker-alert-deliveries",
      status: "mismatch" as const,
    };
    mocks.liveness.mockResolvedValue(heartbeat);
    mocks.deploymentConfig.mockReturnValue(appIdentity);
    mocks.compareIdentity.mockReturnValue(temporalIdentityComparison);

    await renderPage();

    expect(mocks.liveness).toHaveBeenCalledTimes(1);
    const status = await mocks.trustSection.mock.calls[0]?.[0].status;
    expect(mocks.compareIdentity).toHaveBeenCalledWith(appIdentity, heartbeat);
    expect(mocks.trustSection).toHaveBeenCalledWith(
      expect.objectContaining({
        status: expect.any(Promise),
      }),
    );
    expect(status.workerStatus).toEqual({ status: "stale", temporalIdentityComparison });
  });

  it("threads a GA4 setup into the body while preserving the healthy GSC view", async () => {
    const ga4Setup = {
      error: "Couldn't load your GA4 properties. Google Analytics is temporarily unavailable.",
      failureClass: "provider_5xx",
      properties: [],
      provider: "ga4",
    };
    mocks.oauth.mockResolvedValue({ error: null, provider: "ga4", setup: ga4Setup });

    await renderPage({
      connect: "ga4",
      google: "select",
      period: "28",
      property: "sc-domain:bisibility.com",
      provider: "ga4",
    });

    expect(mocks.bodySection).toHaveBeenCalledWith(
      expect.objectContaining({ ga4Oauth: { error: null, provider: "ga4", setup: ga4Setup } }),
    );
    expect(mocks.scope).toHaveBeenCalledWith("prj_1", {
      period: "28",
      property: "sc-domain:bisibility.com",
    });
    expect(screen.getByTestId("body-section")).toBeInTheDocument();
    expect(mocks.trustSection).toHaveBeenCalled();
  });

  it("offers the connection instead of a body when no property is selected", async () => {
    mocks.scope.mockResolvedValue({ ...scope, property: null });
    mocks.context.mockResolvedValue({
      ...connected,
      connection: { property: null, status: "not_connected" },
      window: null,
    });

    await renderPage();

    expect(mocks.firstView).not.toHaveBeenCalled();
    // The drawer host is not mounted without a property, so nothing it would need is read.
    expect(mocks.markets).not.toHaveBeenCalled();
    expect(mocks.costContext).not.toHaveBeenCalled();
    expect(mocks.workspace).toHaveBeenCalledWith(expect.objectContaining({ drawers: undefined }));
    expect(mocks.noProperty).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "prj_1", reauth: false }),
    );
    expect(screen.queryByTestId("body-section")).not.toBeInTheDocument();
  });

  it("asks for a reconnect when the stored authorization stopped working", async () => {
    mocks.scope.mockResolvedValue({ ...scope, property: null });
    mocks.context.mockResolvedValue({
      ...connected,
      connection: { property: null, status: "needs_reauth" },
      window: null,
    });

    await renderPage();

    expect(mocks.noProperty).toHaveBeenCalledWith(expect.objectContaining({ reauth: true }));
  });

  it("keeps the strip while a connected property still has no finalized day", async () => {
    mocks.context.mockResolvedValue({ ...connected, window: null });
    mocks.readBody = true;
    mocks.liveness.mockReturnValueOnce(new Promise(() => undefined));

    const rendered = await renderPage();
    expect(
      rendered.container.querySelector('[data-search-console-loading-view="no-data"]'),
    ).not.toBeNull();
    expect(rendered.queryByTestId("body-skeleton")).toBeNull();

    mocks.readBody = false;
    await renderPage();

    expect(mocks.trustSection).toHaveBeenCalled();
    expect(mocks.bodySection).not.toHaveBeenCalled();
    const noDataProps = mocks.noData.mock.calls[1]?.[0];
    const status = await noDataProps.status;
    expect(mocks.noData).toHaveBeenCalledWith(
      expect.objectContaining({
        pauseAction: mocks.pauseImport,
        projectId: "prj_1",
        resumeAction: mocks.resumeImport,
        retryAction: mocks.retryImport,
        status: expect.any(Promise),
      }),
    );
    expect(status).toEqual(
      expect.objectContaining({
        facts: expect.objectContaining({
          connectionStatus: "connected",
          observability: undefined,
          runtime: expect.objectContaining({
            workerStatus: expect.objectContaining({ status: "ok" }),
          }),
          state: undefined,
        }),
      }),
    );
  });

  it("resolves the Google return so the property choice finishes on this page", async () => {
    mocks.oauth.mockResolvedValue({ error: "Consent was refused.", setup: null });

    await renderPage({ google: "error", provider: "gsc", reason: "access_denied" });

    expect(mocks.oauth).toHaveBeenCalledWith("prj_1", {
      google: "error",
      provider: "gsc",
      reason: "access_denied",
    });
    expect(mocks.workspace).toHaveBeenCalledWith(
      expect.objectContaining({ oauth: { error: "Consent was refused.", setup: null } }),
    );
  });
});
