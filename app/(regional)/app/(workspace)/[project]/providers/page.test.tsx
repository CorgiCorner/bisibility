import type { IntegrationCategoryData, ProviderActionHandlers } from "@/lib/integrations/types";
import { redirect } from "@/tests/next-navigation";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import UsagePage from "../usage/page";
import IntegrationsPage from "./page";

const mocks = vi.hoisted(() => ({
  completeGooglePropertySelection: vi.fn(),
  loadStoredGoogleProperties: vi.fn(),
  getIntegrationsView: vi.fn(),
  getProjectMeteringUsage: vi.fn(),
  listProjectBillingConnections: vi.fn(),
  getQueryActor: vi.fn(),
  loadSearchSyncPreflightPlan: vi.fn(),
  integrationCategory: vi.fn(),
  requireReadableProject: vi.fn(),
  readUsageCosts: vi.fn(),
  resolveProjectAccess: vi.fn(),
  saveStoredGoogleProperty: vi.fn(),
  usagePanel: vi.fn(),
}));

const costSummary = {
  canEdit: false,
  catalog: [],
  month: "2026-11",
  projectPublicId: "prj_abcdefghijklmnopqrstuvwx",
  projects: [],
  rows: [
    {
      amountMinor: 100,
      billing: "monthly" as const,
      catalogKey: null,
      currency: "USD",
      endedOn: null,
      id: "cst_exampletool",
      itemMonthlyMinor: 100,
      kind: "custom" as const,
      logoDomain: null,
      name: "Example tool",
      note: null,
      planLabel: "",
      priceChanges: [],
      projectShareMinor: 100,
      projects: [],
      split: "single_project" as const,
      startedOn: "2026-11-01",
    },
  ],
  suggestHref: null,
  tiles: { custom: [], provider: [], seo: [], subscriptions: [] },
  today: "2026-11-10",
};
const meteringSummary = { status: "available", budgets: [] };

vi.mock("@/components/integrations/IntegrationUsagePanel", () => ({
  IntegrationUsagePanel: (props: unknown) => {
    mocks.usagePanel(props);
    return <div>Usage panel</div>;
  },
}));
vi.mock("@/components/integrations/IntegrationCategory", () => ({
  IntegrationCategory: (props: unknown) => {
    mocks.integrationCategory(props);
    return null;
  },
}));
vi.mock("@/components/shell/PageContent", () => ({
  PageContent: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/ui/Card", () => ({
  Card: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/ui/icon-well-styles", () => ({
  iconWellClassName: "",
}));
vi.mock("@/lib/actions/providers", () => ({
  completeGooglePropertySelection: mocks.completeGooglePropertySelection,
  connectProvider: vi.fn(),
  disconnectProvider: vi.fn(),
  loadStoredGoogleProperties: mocks.loadStoredGoogleProperties,
  saveStoredGoogleProperty: mocks.saveStoredGoogleProperty,
  testConnection: vi.fn(),
  updateProviderCost: vi.fn(),
  updateProviderRate: vi.fn(),
  updateProviderSettings: vi.fn(),
}));
vi.mock("@/lib/actions/traffic-sync", () => ({ syncProjectTraffic: vi.fn() }));
vi.mock("@/lib/auth/authorize", () => ({ getProjectRole: () => "owner" }));
vi.mock("@/lib/auth/capabilities", () => ({ canProjectAction: () => true }));
vi.mock("@/lib/dates/request", () => ({
  getResolvedDateFormat: vi.fn().mockResolvedValue({ preference: "auto", resolved: "month_first" }),
}));
vi.mock("@/i18n/document-locale.server", () => ({
  resolveRegionalDocumentLocale: vi.fn().mockResolvedValue({ locale: "en", timeZone: "UTC" }),
}));
vi.mock("@/lib/providers/analytics/google-oauth-pending", () => ({
  getPendingGoogleOAuthSetup: vi.fn(),
}));
vi.mock("@/lib/queries/_auth", () => ({
  getQueryActor: mocks.getQueryActor,
  requireReadableProject: mocks.requireReadableProject,
  resolveProjectAccess: mocks.resolveProjectAccess,
}));
vi.mock("@/lib/cost-items/read", () => ({
  readUsageCosts: mocks.readUsageCosts,
}));
vi.mock("@/lib/metering/user-data", () => ({
  getProjectMeteringUsage: mocks.getProjectMeteringUsage,
}));
vi.mock("@/lib/queries/integrations", () => ({
  getIntegrationsView: mocks.getIntegrationsView,
}));
vi.mock("@/lib/queries/project-billing-connections", () => ({
  listProjectBillingConnections: mocks.listProjectBillingConnections,
}));
vi.mock("@/components/assistant/AssistantFundingSettings", () => ({
  AssistantFundingSettings: () => <section id="assistant-funding" />,
}));
vi.mock("@/lib/assistant/config", () => ({
  assistantConfig: vi.fn().mockResolvedValue({
    enabled: false,
    reason: "not_configured",
    project: {
      publicId: "prj_abcdefghijklmnopqrstuvwx",
      name: "Test",
      role: "owner",
      readOnly: false,
    },
    models: [],
    funding: [],
    fundingPreference: [],
    creditsEnabled: false,
    defaults: { modelId: null, funding: null },
    starters: [],
    limits: { maxUserTextChars: 8000, maxSteps: 6 },
  }),
}));
vi.mock("@/lib/settings/search-sync-metrics", () => ({
  loadSearchSyncPreflightPlan: mocks.loadSearchSyncPreflightPlan,
}));
vi.mock("@phosphor-icons/react/dist/ssr/CaretRight", () => ({ CaretRightIcon: () => null }));
vi.mock("@phosphor-icons/react/dist/ssr/Key", () => ({ KeyIcon: () => null }));
vi.mock("@phosphor-icons/react/dist/ssr/PuzzlePiece", () => ({ PuzzlePieceIcon: () => null }));
vi.mock("@phosphor-icons/react/dist/ssr/Ranking", () => ({ RankingIcon: () => null }));

describe("IntegrationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveProjectAccess.mockResolvedValue({
      publicId: "prj_abcdefghijklmnopqrstuvwx",
    });
    mocks.requireReadableProject.mockResolvedValue({
      actor: { id: "user_1" },
      project: { id: "project_1" },
    });
    mocks.getQueryActor.mockResolvedValue({ id: "user_1" });
    mocks.loadSearchSyncPreflightPlan.mockResolvedValue({
      daysTotal: 93,
      pace: "gentle",
      retentionMonths: 3,
    });
    mocks.readUsageCosts.mockResolvedValue(costSummary);
    mocks.getProjectMeteringUsage.mockResolvedValue(meteringSummary);
    mocks.listProjectBillingConnections.mockResolvedValue([]);
    mocks.getIntegrationsView.mockResolvedValue({
      categories: [
        {
          description: "Connected analytics sources",
          eyebrow: "Analytics",
          id: "analytics",
          providers: [],
          title: "Analytics",
        } satisfies IntegrationCategoryData,
      ],
      connectionCount: 0,
      timeZone: "Europe/Madrid",
    });
  });

  it.each(["usage", "byok"])("redirects the legacy %s tab to its separate page", async (tab) => {
    await IntegrationsPage({
      params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
      searchParams: Promise.resolve({ tab, budget: "edit" }),
    });
    expect(redirect).toHaveBeenCalledWith("/app/prj_abcdefghijklmnopqrstuvwx/usage?budget=edit");
  });

  it("renders Usage without a provider tab strip", async () => {
    render(
      await UsagePage({ params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }) }),
    );
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByText("Usage panel")).toBeInTheDocument();
    expect(screen.getByText("Example tool")).toBeInTheDocument();
    expect(mocks.readUsageCosts).toHaveBeenCalledWith("prj_abcdefghijklmnopqrstuvwx");
    expect(mocks.listProjectBillingConnections).toHaveBeenCalledWith(
      "prj_abcdefghijklmnopqrstuvwx",
    );
    expect(mocks.getIntegrationsView).not.toHaveBeenCalled();
  });

  it("passes connected paid and free providers to the usage panel", async () => {
    mocks.listProjectBillingConnections.mockResolvedValue([
      {
        connectionId: "c1",
        providerId: "serpapi",
        label: "SerpApi",
        credentialSource: "own",
        billable: true,
      },
      {
        connectionId: "c2",
        providerId: "gsc",
        label: "Google Search Console",
        credentialSource: "own",
        billable: false,
      },
    ]);
    render(
      await UsagePage({
        params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
        searchParams: Promise.resolve({ tab: "usage" }),
      }),
    );
    expect(screen.getByText("Example tool")).toBeInTheDocument();
    expect(mocks.usagePanel).toHaveBeenCalledWith(
      expect.objectContaining({
        connections: [
          {
            connectionId: "c1",
            providerId: "serpapi",
            label: "SerpApi",
            credentialSource: "own",
            billable: true,
          },
          {
            connectionId: "c2",
            providerId: "gsc",
            label: "Google Search Console",
            credentialSource: "own",
            billable: false,
          },
        ],
      }),
    );
  });

  it("starts metering while the cost tiles are still loading", async () => {
    let resolveCosts!: (value: typeof costSummary) => void;
    mocks.readUsageCosts.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCosts = resolve;
      }),
    );
    const result = UsagePage({
      params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
      searchParams: Promise.resolve({ budget: "edit" }),
    });
    try {
      await vi.waitFor(() =>
        expect(mocks.getProjectMeteringUsage).toHaveBeenCalledExactlyOnceWith(
          "prj_abcdefghijklmnopqrstuvwx",
        ),
      );
    } finally {
      resolveCosts(costSummary);
    }
    render(await result);
    expect(mocks.usagePanel).toHaveBeenCalledWith(
      expect.objectContaining({ editBudget: true, metering: meteringSummary }),
    );
  });

  it("does not start billing reads when project access fails", async () => {
    const error = new Error("project access denied");
    mocks.resolveProjectAccess.mockRejectedValueOnce(error);

    await expect(
      UsagePage({ params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }) }),
    ).rejects.toBe(error);
    expect(mocks.getProjectMeteringUsage).not.toHaveBeenCalled();
    expect(mocks.listProjectBillingConnections).not.toHaveBeenCalled();
  });

  it("does not render the self-host provider banner", async () => {
    render(
      await IntegrationsPage({
        params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
      }),
    );

    expect(screen.queryByText("Bring your own providers.")).not.toBeInTheDocument();
  });

  it("opens the provider requested by the connect query", async () => {
    render(
      await IntegrationsPage({
        params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
        searchParams: Promise.resolve({ connect: "gsc" }),
      }),
    );

    expect(mocks.integrationCategory.mock.calls[0]?.[0]).toMatchObject({
      initialConnectProviderId: "gsc",
    });
  });

  it("wires verified Google property selection into integration drawers", async () => {
    render(
      await IntegrationsPage({
        params: Promise.resolve({ project: "prj_abcdefghijklmnopqrstuvwx" }),
      }),
    );

    const props = mocks.integrationCategory.mock.calls[0]?.[0] as {
      actions: ProviderActionHandlers;
    };
    expect(props.actions.completeGooglePropertySelection).toBe(
      mocks.completeGooglePropertySelection,
    );
    expect(props.actions.loadStoredGoogleProperties).toBe(mocks.loadStoredGoogleProperties);
    expect(props.actions.saveStoredGoogleProperty).toBe(mocks.saveStoredGoogleProperty);
    expect(mocks.loadSearchSyncPreflightPlan).toHaveBeenCalledWith("prj_abcdefghijklmnopqrstuvwx");
    expect(props).toMatchObject({
      deploymentMode: "self-host",
      searchSyncPlan: { daysTotal: 93, pace: "gentle", retentionMonths: 3 },
      timeZone: "Europe/Madrid",
    });
  });
});
