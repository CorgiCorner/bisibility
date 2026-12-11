// @vitest-environment jsdom
import { FirstCheckOfferProvider } from "@/components/onboarding/first-check-offer-context";
import { renderWithOnboardingMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingWizard } from "./OnboardingWizard";
import { project } from "./OnboardingWizard.test-utils";
import { previewDefaultsFixture } from "./reviewed-defaults-test-fixture";

function baseActions() {
  return {
    addKeywordsAction: vi.fn(async () => ({
      created: 3,
      persistedKeywordCount: 3,
      keywords: [],
      skippedDuplicates: 0,
    })),
    completeGooglePropertySelectionAction: vi.fn(async (input: { property: string }) => ({
      property: input.property,
    })),
    completeOnboardingAction: vi.fn(async () => ({ completed: true })),
    connectProviderAction: vi.fn(async () => undefined),
    createMarketAction: vi.fn(),
    createProjectAction: vi.fn(async () => ({ ok: true as const, project })),
    deriveWebsiteAction: vi.fn(async () => ({ domain: "example.com", name: "Example" })),
    fetchRankedKeywordSuggestionsAction: vi.fn(async () => ({ reason: "no_source" as const })),
    getObservedPositionsAction: vi.fn(async () => []),
    importTopQueriesAction: vi.fn(async () => ({ queries: [] })),
    installSampleDataAction: vi.fn(async () => ({ destination: "/app/prj_sample/dashboard" })),
    loadStoredGooglePropertiesAction: vi.fn(async () => ({
      properties: [],
      provider: "gsc" as const,
    })),
    listFirstCheckCandidatesAction: vi.fn(async () => ({
      candidates: [],
      hasAnalyticsSource: false,
      isSampleProject: false,
      providerReady: false,
    })),
    runFirstCheckPreviewAction: vi.fn(async () => ({
      position: null,
      recordedCostCents: 0,
      provider: "dataforseo",
      rankingUrl: null,
      status: "completed" as const,
    })),
    saveMarketsAction: vi.fn(async (input: { marketKeys: string[] }) => ({
      marketKeys: input.marketKeys,
    })),
    saveStoredGooglePropertyAction: vi.fn(async (input: { property: string }) => ({
      property: input.property,
      status: "saved" as const,
    })),
    syncProjectTrafficAction: vi.fn(async () => undefined),
    testProviderConnectionAction: vi.fn(async () => ({ message: "Connected", ok: true })),
    previewProjectDefaultsAction: vi.fn(previewDefaultsFixture),
    updateProjectDefaultsAction: vi.fn(async () => ({ kind: "saved" as const, nextCheckAt: null })),
  };
}

describe("Simplified 3-step Free First Check onboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows 3 steps without Rank data and collapses defaults with a live 25-row counter on Step 2", () => {
    render(
      <FirstCheckOfferProvider active maxKeywords={25} slot={null}>
        <OnboardingWizard
          actions={baseActions()}
          costPerCheckCents={null}
          dataResidencyMessage=""
          gscJustConnected={false}
          gscOAuthConfigured
          gscPropertyLabel={null}
          hasAnalyticsSource={false}
          hasOtherAnalyticsSource={false}
          initialFlowState={{ devices: ["mobile"], locations: ["US"], projectId: project.publicId }}
          initialKeywordCount={0}
          initialProject={project}
          initialStep={3}
          monthlyCapCents={5000}
          providerConnected={false}
          rankedKeywordConnections={[]}
        />
      </FirstCheckOfferProvider>,
    );

    expect(screen.getByTestId("onboarding-step-header")).toHaveTextContent("Step 3 of 4");
    expect(screen.queryByText("Rank data")).not.toBeInTheDocument();
    expect(screen.getByTestId("tracking-defaults-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    const textarea = screen.getByPlaceholderText("One keyword per line");
    fireEvent.change(textarea, { target: { value: "seo tool\nrank tracker\nkeyword monitor" } });
    expect(screen.getByTestId("free-first-check-row-counter")).toHaveTextContent(
      "3 of 25 free check rows selected - all of them will run at $0 cost.",
    );

    const thirtyLines = Array.from({ length: 30 }, (_, idx) => `keyword ${idx + 1}`).join("\n");
    fireEvent.change(textarea, { target: { value: thirtyLines } });
    expect(screen.getByTestId("free-first-check-row-counter")).toHaveTextContent(
      "First 25 of 30 rows will run in your free check. The remaining 5 rows stay saved for a paid plan.",
    );
  });

  it("renders a focused Step 3 without the Data source Not connected table and demotes Open app", () => {
    render(
      <FirstCheckOfferProvider
        active
        maxKeywords={25}
        slot={<div data-testid="mock-free-offer-slot">Verify & run free check</div>}
      >
        <OnboardingWizard
          actions={baseActions()}
          costPerCheckCents={null}
          dataResidencyMessage=""
          gscJustConnected={false}
          gscOAuthConfigured
          gscPropertyLabel={null}
          hasAnalyticsSource={false}
          hasOtherAnalyticsSource={false}
          initialFlowState={{ devices: ["mobile"], locations: ["US"], projectId: project.publicId }}
          initialKeywordCount={10}
          initialProject={project}
          initialStep={4}
          monthlyCapCents={5000}
          providerConnected={false}
          rankedKeywordConnections={[]}
        />
      </FirstCheckOfferProvider>,
    );

    expect(screen.getByTestId("onboarding-step-header")).toHaveTextContent("Step 4 of 4");
    expect(screen.getByTestId("mock-free-offer-slot")).toBeInTheDocument();
    expect(screen.queryByText("Not connected")).not.toBeInTheDocument();
    expect(screen.getByText("Have your own API key?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip for now - open app" })).toBeInTheDocument();
  });

  it("shows free-check hint on Step 1", () => {
    render(
      <FirstCheckOfferProvider
        active
        domainVerified={false}
        maxKeywords={25}
        verifySlot={<div data-testid="mock-dns-verify-slot">DNS TXT</div>}
      >
        <OnboardingWizard
          actions={baseActions()}
          costPerCheckCents={null}
          dataResidencyMessage=""
          gscJustConnected={false}
          gscOAuthConfigured
          gscPropertyLabel={null}
          hasAnalyticsSource={false}
          hasOtherAnalyticsSource={false}
          initialFlowState={{ projectId: project.publicId }}
          initialKeywordCount={0}
          initialProject={project}
          initialStep={1}
          monthlyCapCents={5000}
          providerConnected={false}
          rankedKeywordConnections={[]}
        />
      </FirstCheckOfferProvider>,
    );

    expect(screen.getByTestId("step1-free-check-hint")).toBeInTheDocument();
  });

  it("renders Step 2 Verify domain with skip and BYOK toggle when unverified", () => {
    render(
      <FirstCheckOfferProvider
        active
        domainVerified={false}
        maxKeywords={25}
        verifySlot={<div data-testid="mock-dns-verify-slot">DNS TXT</div>}
      >
        <OnboardingWizard
          actions={baseActions()}
          costPerCheckCents={null}
          dataResidencyMessage=""
          gscJustConnected={false}
          gscOAuthConfigured
          gscPropertyLabel={null}
          hasAnalyticsSource={false}
          hasOtherAnalyticsSource={false}
          initialFlowState={{ projectId: project.publicId }}
          initialKeywordCount={0}
          initialProject={project}
          initialStep={2}
          monthlyCapCents={5000}
          providerConnected={false}
          rankedKeywordConnections={[]}
        />
      </FirstCheckOfferProvider>,
    );

    expect(screen.getByTestId("onboarding-step-header")).toHaveTextContent("Step 2 of 4");
    expect(screen.getByTestId("onboarding-verify-domain-step")).toBeInTheDocument();
    expect(screen.getByTestId("mock-dns-verify-slot")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Connect API key" }));
    expect(screen.queryByTestId("onboarding-verify-domain-step")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Verify domain instead" }));
    expect(screen.getByTestId("onboarding-verify-domain-step")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(screen.getByTestId("onboarding-step-header")).toHaveTextContent("Step 3 of 4");
  });

  it("enables Step 2 Continue and shows verified banner when domainVerified is true", () => {
    render(
      <FirstCheckOfferProvider
        active
        domainVerified
        maxKeywords={25}
        verifySlot={<div data-testid="mock-dns-verify-slot">DNS TXT</div>}
      >
        <OnboardingWizard
          actions={baseActions()}
          costPerCheckCents={null}
          dataResidencyMessage=""
          gscJustConnected={false}
          gscOAuthConfigured
          gscPropertyLabel={null}
          hasAnalyticsSource={false}
          hasOtherAnalyticsSource={false}
          initialFlowState={{ projectId: project.publicId }}
          initialKeywordCount={0}
          initialProject={project}
          initialStep={2}
          monthlyCapCents={5000}
          providerConnected={false}
          rankedKeywordConnections={[]}
        />
      </FirstCheckOfferProvider>,
    );

    expect(screen.getByTestId("onboarding-verify-domain-verified")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Skip for now" })).not.toBeInTheDocument();
  });

  it("keeps the full 4-step flow when the account has a connected BYOK provider", () => {
    render(
      <FirstCheckOfferProvider active maxKeywords={25} slot={null}>
        <OnboardingWizard
          actions={baseActions()}
          costPerCheckCents={null}
          dataResidencyMessage=""
          gscJustConnected={false}
          gscOAuthConfigured
          gscPropertyLabel={null}
          hasAnalyticsSource={false}
          hasOtherAnalyticsSource={false}
          initialFlowState={{
            devices: ["mobile"],
            locations: ["US"],
            projectId: project.publicId,
            providerId: "dataforseo",
          }}
          initialKeywordCount={0}
          initialProject={project}
          initialStep={3}
          monthlyCapCents={5000}
          providerConnected
          rankedKeywordConnections={[]}
        />
      </FirstCheckOfferProvider>,
    );

    expect(screen.getByTestId("onboarding-step-header")).toHaveTextContent("Step 3 of 4");
    expect(screen.getByText("Rank data")).toBeInTheDocument();
  });

  it("ignores stale URL providerId when no SERP provider is connected", () => {
    const baseProps = {
      actions: baseActions(),
      costPerCheckCents: null,
      dataResidencyMessage: "",
      gscJustConnected: false,
      gscOAuthConfigured: true,
      gscPropertyLabel: null,
      hasAnalyticsSource: false,
      hasOtherAnalyticsSource: false,
      initialFlowState: {
        devices: ["mobile" as const],
        locations: ["US"],
        projectId: project.publicId,
        providerId: "dataforseo",
      },
      initialKeywordCount: 0,
      initialProject: project,
      initialSerpConnections: {},
      monthlyCapCents: 5000,
      providerConnected: false,
      rankedKeywordConnections: [],
    };

    const { unmount } = render(
      <FirstCheckOfferProvider
        active
        domainVerified={false}
        maxKeywords={25}
        verifySlot={<div data-testid="mock-dns-verify-slot">DNS TXT</div>}
      >
        <OnboardingWizard {...baseProps} initialStep={1} />
      </FirstCheckOfferProvider>,
    );
    expect(screen.getByTestId("step1-free-check-hint")).toBeInTheDocument();
    unmount();

    render(
      <FirstCheckOfferProvider
        active
        domainVerified={false}
        maxKeywords={25}
        verifySlot={<div data-testid="mock-dns-verify-slot">DNS TXT</div>}
      >
        <OnboardingWizard {...baseProps} initialStep={2} />
      </FirstCheckOfferProvider>,
    );
    expect(screen.getByTestId("onboarding-verify-domain-step")).toBeInTheDocument();
    expect(screen.getByText("1 free check · up to 25 keywords · $0")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Rank data" })).not.toBeInTheDocument();
  });
});
