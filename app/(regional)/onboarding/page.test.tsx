import { join } from "node:path";
import type { Prisma } from "@/lib/generated/prisma/client";
import { bindingBudgetFixture } from "@/lib/metering/binding-budget-test-fixture";
import { adoptedTimestampQuery, utcTimestampControl } from "@/lib/metering/read.test-fixture";
import { redirect } from "@/tests/next-navigation";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OnboardingPage from "./page";

const mocks = vi.hoisted(() => ({
  accountDataSource: vi.fn(
    async (children: ReactNode, _options?: { onboardingOffer?: boolean }) => children,
  ),
  demo: vi.fn(() => ({ kind: "disabled" })),
  projectBudgetCapCents: vi.fn(async (_projectId: string) => 5000),
  existingOnboardingPlaceLocationKeys: vi.fn(),
  explicitDeploymentDataRegionLabel: vi.fn(),
  getIntegrationCategories: vi.fn(),
  getInstanceAdminSession: vi.fn(),
  getKeywordCount: vi.fn(),
  getOnboardingNextCheckAt: vi.fn(),
  getOnboardingTrackingStartedAt: vi.fn(async () => null as string | null),
  getOnboardingProjectMarketKeys: vi.fn(),
  getOnboardingKeywordTexts: vi.fn(),
  getProjectCostContext: vi.fn(),
  getRequestProjectDefaults: vi.fn(),
  listWorkspaces: vi.fn(),
  listFirstCheckCandidates: vi.fn(async () => ({ candidates: [] as unknown[] })),
  completeProjectOnboarding: vi.fn(),
  prisma: {
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    $queryRawUnsafe: vi.fn(),
    $executeRawUnsafe: vi.fn(),
    apiKey: { findFirst: vi.fn() },
    providerConnection: { findUnique: vi.fn() },
  },
  requireReadableProject: vi.fn(),
  listEligibleRankedKeywordConnections: vi.fn(),
  quickCreate: vi.fn((_props: unknown) => null),
  wizard: vi.fn((_props: unknown) => null),
}));

vi.mock("@/lib/capacity/client-actions", () => ({
  addKeywordsMatrix: vi.fn(),
  createProjectMarket: vi.fn(),
  updateDefaultRankCheckSettings: vi.fn(),
}));
vi.mock("@/components/settings/AccountDataSourceExtension", () => ({
  renderAccountDataSourceExtension: mocks.accountDataSource,
}));
vi.mock("@/lib/demo/config", () => ({ readDemoConfig: mocks.demo }));

vi.mock("@/components/onboarding/QuickCreateProjectCard", () => ({
  QuickCreateProjectCard: (props: unknown) => mocks.quickCreate(props),
}));
vi.mock("@/components/onboarding/OnboardingWizard", () => ({
  OnboardingWizard: (props: unknown) => mocks.wizard(props),
}));
vi.mock("@/lib/auth/instance-admin", () => ({
  getInstanceAdminSession: mocks.getInstanceAdminSession,
}));
vi.mock("@/lib/actions/competitors", () => ({ addManagedCompetitor: vi.fn() }));
vi.mock("@/lib/actions/rank-check-preview", () => ({
  listFirstCheckCandidates: mocks.listFirstCheckCandidates,
  getObservedPositions: vi.fn(),
  runFirstCheckPreview: vi.fn(),
}));
vi.mock("@/lib/actions/keyword", () => ({ addKeywordsMatrix: vi.fn() }));
vi.mock("@/lib/actions/keyword-suggest", () => ({ importTopQueries: vi.fn() }));
vi.mock("@/lib/actions/project-market-create", () => ({ createProjectMarket: vi.fn() }));
vi.mock("@/lib/actions/project", () => ({
  completeProjectOnboarding: mocks.completeProjectOnboarding,
}));
vi.mock("@/lib/actions/providers", () => ({
  completeGooglePropertySelection: vi.fn(),
  connectProvider: vi.fn(),
  loadStoredGoogleProperties: vi.fn(),
  saveStoredGoogleProperty: vi.fn(),
  testConnection: vi.fn(),
}));
vi.mock("@/lib/actions/settings", () => ({ updateDefaultRankCheckSettings: vi.fn() }));
vi.mock("@/lib/actions/traffic-sync", () => ({ syncProjectTraffic: vi.fn() }));
vi.mock("@/lib/deployment/deployment", () => ({
  explicitDeploymentDataRegionLabel: mocks.explicitDeploymentDataRegionLabel,
}));
vi.mock("@/i18n/document-locale.server", () => ({
  resolveRegionalDocumentLocale: async () => ({ locale: "en", timeZone: "UTC" }),
}));
vi.mock("@/lib/auth/audit", () => ({
  requiredPublicAuditId: (id: string) => id,
  writeAudit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/providers/analytics/google-client", () => ({
  isGoogleOAuthConfigured: () => true,
}));
vi.mock("@/lib/providers/crypto", () => ({
  decryptProviderCredentials: () => ({ login: "sc-domain:example.com" }),
}));
vi.mock("@/lib/queries/_auth", () => ({
  getQuerySession: vi.fn().mockResolvedValue(null),
  requireReadableProject: mocks.requireReadableProject,
}));
vi.mock("@/lib/queries/cost-calculator", () => ({
  getProjectCostContext: mocks.getProjectCostContext,
}));
vi.mock("@/lib/queries/integrations", () => ({
  getIntegrationCategories: mocks.getIntegrationCategories,
}));
vi.mock("@/lib/queries/onboarding", () => ({
  existingOnboardingPlaceLocationKeys: mocks.existingOnboardingPlaceLocationKeys,
  getOnboardingGscPropertyLabel: vi.fn(async () => null),
  getOnboardingLocationDetails: vi.fn(async () => []),
  getOnboardingKeywordCount: mocks.getKeywordCount,
  getOnboardingNextCheckAt: mocks.getOnboardingNextCheckAt,
  getOnboardingTrackingStartedAt: mocks.getOnboardingTrackingStartedAt,
  getOnboardingProjectMarketKeys: mocks.getOnboardingProjectMarketKeys,
  getOnboardingKeywordTexts: mocks.getOnboardingKeywordTexts,
}));
vi.mock("@/lib/queries/workspaces", () => ({ listWorkspaces: mocks.listWorkspaces }));
vi.mock("@/lib/queries/workspace-request-data", () => ({
  getRequestProjectDefaults: mocks.getRequestProjectDefaults,
}));
vi.mock("@/lib/rank-check/budget", () => ({ DEFAULT_MONTHLY_COST_CAP_CENTS: 5_000 }));
vi.mock("@/lib/ranked-keywords/service", () => ({
  listEligibleRankedKeywordConnections: mocks.listEligibleRankedKeywordConnections,
}));
vi.mock("./update-project", () => ({ updateOnboardingProject: vi.fn() }));
vi.mock("./actions", () => ({
  createOnboardingProject: vi.fn(),
  deriveOnboardingWebsite: vi.fn(),
  saveOnboardingMarkets: vi.fn(),
}));

vi.mock("@/lib/metering/project-budget-read", () => ({
  projectBudgetCapCents: mocks.projectBudgetCapCents,
}));
vi.mock("@/lib/metering/rank-check-budget-read", () => ({
  rankCheckBudgetCapCents: mocks.projectBudgetCapCents,
}));

const project = {
  budgetCapCents: 5_000,
  domain: "example.com",
  id: "project_1",
  name: "Example",
  ownerId: "owner",
  publicId: "prj_1",
};

describe("OnboardingPage", () => {
  it("shows each settings change from the Store instead of the stale project column", async () => {
    const { setProjectSpendingLimit } = await import("@/lib/metering/project-spending-limit");
    const { projectBudgetCapCents } = await vi.importActual<
      typeof import("@/lib/metering/project-budget-read")
    >("@/lib/metering/project-budget-read");
    // DOM transformation rewrites import.meta asset URLs; pin the real repository migrations.
    const fixture = await bindingBudgetFixture("own", {
      migrationsRoot: join(process.cwd(), "prisma", "migrations"),
    });
    try {
      mocks.prisma.$queryRaw.mockImplementation(fixture.tx.$queryRaw);
      mocks.prisma.$executeRaw.mockImplementation(fixture.tx.$executeRaw);
      mocks.prisma.$queryRawUnsafe.mockImplementation(fixture.tx.$queryRawUnsafe);
      mocks.prisma.$executeRawUnsafe.mockImplementation(fixture.tx.$executeRawUnsafe);
      const tx = {
        ...fixture.tx,
        project: {
          findUnique: async () => project,
          findUniqueOrThrow: async () => ({
            ...project,
            publicId: "prj_abcdefghijklmnopqrstuvwx",
            isSample: false,
            writeMode: "active",
          }),
        },
      } as unknown as Prisma.TransactionClient;
      for (const capCents of [777, 222]) {
        await setProjectSpendingLimit(tx, {
          actor: { id: "owner", memberships: [{ projectId: project.id, role: "owner" }] },
          projectPublicId: "prj_abcdefghijklmnopqrstuvwx",
          capCents,
        });
        mocks.projectBudgetCapCents.mockImplementationOnce(projectBudgetCapCents);
        render(await OnboardingPage({ searchParams: Promise.resolve({ step: "2" }) }));
        expect(mocks.wizard.mock.calls.at(-1)?.[0]).toMatchObject({ monthlyCapCents: capCents });
      }
    } finally {
      await fixture.close();
    }
  }, 15000);
  it.each([
    ["actor_mismatch", "Sign back in to the account that started the connection"],
    ["credentials_decrypt", "Remove app access in your Google account and reconnect"],
    ["google_denied", "Google reported the connection was declined."],
    ["no_refresh_token", "Google did not return a refresh token."],
    ["state_cookie_mismatch", "The sign-in flow expired or was restarted."],
    ["state_expired", "The sign-in flow expired or was restarted."],
    ["store_failed", "Google sign-in worked but our server could not finish the connection."],
    ["token_exchange", "Google sign-in worked but our server could not finish the connection."],
    [null, "Google connection wasn't completed."],
    ["unknown", "Google connection wasn't completed."],
  ] as const)("maps Google OAuth reason %s to its page-owned remedy", async (reason, copy) => {
    render(
      await OnboardingPage({
        searchParams: Promise.resolve({
          google: "error",
          provider: "gsc",
          reason: reason ?? undefined,
          step: "2",
        }),
      }),
    );
    const props = mocks.wizard.mock.calls.at(-1)?.[0] as {
      gscGoogleOAuth: { error: string } | null;
    };
    expect(props.gscGoogleOAuth?.error).toContain(copy);
  });

  it.each([
    [null, ""],
    ["EU", "Your data is stored and processed in the EU."],
    ["US", "Your data is stored and processed in the US."],
  ] as const)("passes residency only for explicit region %s", async (region, expected) => {
    mocks.explicitDeploymentDataRegionLabel.mockReturnValue(region);
    render(await OnboardingPage({ searchParams: Promise.resolve({ step: "2" }) }));
    expect(mocks.wizard.mock.calls.at(-1)?.[0]).toMatchObject({ dataResidencyMessage: expected });
  });

  it.each([false, true])(
    "exposes the sample action only with instance-admin access (%s)",
    async (isAdmin) => {
      mocks.getInstanceAdminSession.mockResolvedValue(isAdmin ? { user: { id: "user_1" } } : null);
      render(await OnboardingPage({ searchParams: Promise.resolve({ new: "1" }) }));
      const props = mocks.quickCreate.mock.calls[0][0] as {
        installSampleDataAction?: unknown;
      };
      if (isAdmin) expect(props.installSampleDataAction).toBeTypeOf("function");
      else expect(props.installSampleDataAction).toBeUndefined();
    },
  );
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.demo.mockReturnValue({ kind: "disabled" });
    mocks.prisma.$queryRawUnsafe.mockImplementation(adoptedTimestampQuery);
    mocks.prisma.$executeRaw.mockImplementation(utcTimestampControl);
    mocks.explicitDeploymentDataRegionLabel.mockReturnValue(null);
    mocks.getInstanceAdminSession.mockResolvedValue(null);
    redirect.mockImplementation((href: string) => {
      throw new Error(`redirect:${href}`);
    });
    mocks.listWorkspaces.mockResolvedValue([{ publicId: "prj_1" }]);
    mocks.requireReadableProject.mockResolvedValue({ actor: { id: "owner" }, project });
    mocks.getIntegrationCategories.mockResolvedValue([]);
    mocks.getProjectCostContext.mockResolvedValue({ costPerCheckCents: null });
    mocks.existingOnboardingPlaceLocationKeys.mockResolvedValue(new Set<string>());
    mocks.getOnboardingNextCheckAt.mockResolvedValue(null);
    mocks.getOnboardingProjectMarketKeys.mockResolvedValue([]);
    mocks.getOnboardingKeywordTexts.mockResolvedValue([]);
    mocks.getRequestProjectDefaults.mockResolvedValue(null);
    mocks.prisma.apiKey.findFirst.mockResolvedValue(null);
    mocks.prisma.providerConnection.findUnique.mockResolvedValue(null);
    mocks.listEligibleRankedKeywordConnections.mockResolvedValue([]);
  });

  it.each([
    [
      [
        { publicId: "prj_draft", onboardingCompletedAt: null },
        { publicId: "prj_default", onboardingCompletedAt: null, isDefault: true },
      ],
      "/app/projects",
    ],
    [
      [
        { publicId: "prj_draft", onboardingCompletedAt: null },
        { publicId: "prj_ready", onboardingCompletedAt: new Date() },
      ],
      "/app/projects",
    ],
    [[{ publicId: "prj_draft", onboardingCompletedAt: null }], "/app/projects"],
  ])("links back to /app/projects when workspaces exist", async (workspaces, href) => {
    mocks.listWorkspaces.mockResolvedValue(workspaces);
    render(await OnboardingPage({ searchParams: Promise.resolve({ new: "1" }) }));
    expect(screen.getByRole("link", { name: "Back to projects" })).toHaveAttribute("href", href);
    expect(mocks.completeProjectOnboarding).not.toHaveBeenCalled();
  });

  it("omits project navigation when there is no project to return to", async () => {
    mocks.listWorkspaces.mockResolvedValue([]);
    render(await OnboardingPage({ searchParams: Promise.resolve({ new: "1" }) }));
    expect(screen.queryByRole("link", { name: "Back to projects" })).not.toBeInTheDocument();
  });

  it.each([
    ["owner", { id: "owner", role: "owner" }, true],
    ["member", { id: "member", role: "member" }, false],
    [
      "project admin",
      { id: "admin", role: "member", memberships: [{ projectId: project.id, role: "admin" }] },
      false,
    ],
    ["instance admin", { id: "instance_admin", role: "admin" }, false],
  ])("scopes the account offer to the persisted owner for %s", async (_role, actor, allowed) => {
    mocks.requireReadableProject.mockResolvedValue({ actor, project });
    await OnboardingPage({ searchParams: Promise.resolve({ projectId: "prj_1", step: "2" }) });
    expect(mocks.accountDataSource).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      onboardingOffer: allowed,
    });
  });

  it.each([{}, { new: "1" }, { website: "new.example.com" }])(
    "keeps the self account offer ready before creating a project: %j",
    async (params) => {
      mocks.listWorkspaces.mockResolvedValue([]);
      await OnboardingPage({ searchParams: Promise.resolve(params) });
      expect(mocks.accountDataSource).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        onboardingOffer: true,
      });
      expect(mocks.requireReadableProject).not.toHaveBeenCalled();
    },
  );

  it.each(["editable", "legacy-read-only"])(
    "keeps the account offer out of %s demo",
    async (kind) => {
      mocks.demo.mockReturnValue({ kind });
      await OnboardingPage({ searchParams: Promise.resolve({ projectId: "prj_1", step: "2" }) });
      expect(mocks.accountDataSource).not.toHaveBeenCalled();
    },
  );

  it("restores saved keyword text and tracking defaults on the keyword step", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getOnboardingKeywordTexts.mockResolvedValue(["rank tracker", "seo api"]);
    mocks.getRequestProjectDefaults.mockResolvedValue({
      frequency: "daily",
      device: "mobile",
      serpDepth: 50,
      jitterMinutes: 15,
      cronExpression: "30 8 * * *",
      timezone: "Europe/Warsaw",
    });
    render(
      await OnboardingPage({ searchParams: Promise.resolve({ step: "3", projectId: "prj_1" }) }),
    );
    expect(mocks.wizard.mock.calls[0]?.[0]).toMatchObject({
      initialKeywordCount: 2,
      initialKeywordDraft: "rank tracker\nseo api",
      initialKeywordText: "rank tracker",
      initialProject: {
        frequency: "daily",
        serpDepth: 50,
        jitterMinutes: 15,
        cronExpression: "30 8 * * *",
        timezone: "Europe/Warsaw",
      },
    });
  });

  it("loads existing first-check results before rendering a resumed final step", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getOnboardingKeywordTexts.mockResolvedValue(["rank tracker"]);
    const saved = {
      publicId: "kw_saved",
      text: "rank tracker",
      previousResult: { status: "completed" },
    };
    mocks.listFirstCheckCandidates.mockResolvedValueOnce({ candidates: [saved] });
    render(
      await OnboardingPage({ searchParams: Promise.resolve({ step: "4", projectId: "prj_1" }) }),
    );
    expect(mocks.listFirstCheckCandidates).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        projectId: "prj_1",
        keywordText: "rank tracker",
        includeExisting: true,
      }),
    );
    expect(mocks.wizard.mock.calls[0]?.[0]).toMatchObject({ initialFirstCheckCandidates: [saved] });
  });

  it("resolves the actor's first project by public id when the URL has no project", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);

    await expect(
      OnboardingPage({
        searchParams: Promise.resolve({ step: "4" }),
      }),
    ).resolves.toBeTruthy();

    expect(mocks.requireReadableProject).toHaveBeenCalledWith("prj_1");
  });

  it("starts with 1-step QuickCreateProjectCard even when the actor already has a project", async () => {
    const page = await OnboardingPage({
      searchParams: Promise.resolve({ new: "1" }),
    });
    render(page);

    expect(redirect).not.toHaveBeenCalled();
    expect(mocks.requireReadableProject).not.toHaveBeenCalled();
    expect(mocks.quickCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        existingProjectCount: 1,
      }),
    );
    expect(mocks.getOnboardingProjectMarketKeys).not.toHaveBeenCalled();
  });

  it("excludes sample projects from existingProjectCount so first real project goes to getting-started", async () => {
    mocks.listWorkspaces.mockResolvedValue([
      {
        domain: "sample.example",
        id: "prj_sample",
        isDefault: false,
        isSample: true,
        keywordCount: 5,
        latestCompletedRankCheckAt: null,
        name: "Sample",
        onboardingCompletedAt: new Date("2026-01-01T00:00:00.000Z"),
        plan: "free",
        publicId: "prj_sample",
        role: "owner",
        writeMode: "active",
      },
    ]);
    const page = await OnboardingPage({ searchParams: Promise.resolve({}) });
    render(page);

    expect(mocks.quickCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        existingProjectCount: 0,
      }),
    );
  });

  it("starts a fresh 1-step flow and passes the first website through with only the safety cap", async () => {
    const firstWebsite = `not valid & still raw ${"x".repeat(2_100)}`;
    const page = await OnboardingPage({
      searchParams: Promise.resolve({ website: [firstWebsite, "ignored.example"] }),
    });
    render(page);

    expect(mocks.requireReadableProject).not.toHaveBeenCalled();
    expect(mocks.quickCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        initialWebsite: firstWebsite.slice(0, 2_048),
      }),
    );
  });

  it("renders QuickCreateProjectCard on /onboarding without step even when an existing project has no domain", async () => {
    mocks.requireReadableProject.mockResolvedValue({
      actor: { id: "owner" },
      project: { ...project, domain: null },
    });
    mocks.getKeywordCount.mockResolvedValue(0);

    const page = await OnboardingPage({
      searchParams: Promise.resolve({}),
    });
    render(page);

    expect(redirect).not.toHaveBeenCalled();
    expect(mocks.quickCreate).toHaveBeenCalledOnce();
  });

  it("sends a domain-less project back to create-project from later steps", async () => {
    mocks.requireReadableProject.mockResolvedValue({
      actor: { id: "owner" },
      project: { ...project, domain: null },
    });
    mocks.getKeywordCount.mockResolvedValue(0);

    await expect(
      OnboardingPage({
        searchParams: Promise.resolve({ projectId: "prj_1", step: "2" }),
      }),
    ).rejects.toThrow("redirect:/onboarding?step=1");

    expect(redirect).toHaveBeenCalledWith(
      "/onboarding?step=1&projectId=prj_1&loc=US&device=mobile",
    );
  });

  it("hydrates resumed market defaults from the active and paused registry", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getOnboardingProjectMarketKeys.mockResolvedValue(["US", "ES@en"]);

    const page = await OnboardingPage({
      searchParams: Promise.resolve({ projectId: "prj_1", step: "4" }),
    });
    render(page);

    expect(mocks.getOnboardingProjectMarketKeys).toHaveBeenCalledWith("prj_1");
    expect(mocks.wizard).toHaveBeenCalledWith(
      expect.objectContaining({
        initialFlowState: expect.objectContaining({ locations: ["US", "ES@en"] }),
      }),
    );
  });

  it("keeps explicit draft locations instead of replacing them from the registry", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getOnboardingProjectMarketKeys.mockResolvedValue(["US", "ES@en"]);

    const page = await OnboardingPage({
      searchParams: Promise.resolve({ loc: "PL", projectId: "prj_1", step: "4" }),
    });
    render(page);

    expect(mocks.getOnboardingProjectMarketKeys).not.toHaveBeenCalled();
    expect(mocks.wizard).toHaveBeenCalledWith(
      expect.objectContaining({
        initialFlowState: expect.objectContaining({ locations: ["PL"] }),
      }),
    );
  });

  it("hydrates the registry when every explicit location parameter is invalid", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getOnboardingProjectMarketKeys.mockResolvedValue(["US", "ES@en"]);

    const page = await OnboardingPage({
      searchParams: Promise.resolve({
        country: "Atlantis",
        loc: ["invalid", "not/a/key"],
        projectId: "prj_1",
        step: "4",
      }),
    });
    render(page);

    expect(mocks.getOnboardingProjectMarketKeys).toHaveBeenCalledWith("prj_1");
    expect(mocks.wizard).toHaveBeenCalledWith(
      expect.objectContaining({
        initialFlowState: expect.objectContaining({ locations: ["US", "ES@en"] }),
      }),
    );
  });

  it("hydrates the registry when the only explicit city does not exist", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getOnboardingProjectMarketKeys.mockResolvedValue(["PL"]);

    const page = await OnboardingPage({
      searchParams: Promise.resolve({
        loc: "US/Nowhere",
        projectId: "prj_1",
        step: "4",
      }),
    });
    render(page);

    expect(mocks.existingOnboardingPlaceLocationKeys).toHaveBeenCalledWith(["US/Nowhere"]);
    expect(mocks.getOnboardingProjectMarketKeys).toHaveBeenCalledWith("prj_1");
    expect(mocks.wizard).toHaveBeenCalledWith(
      expect.objectContaining({
        initialFlowState: expect.objectContaining({ locations: ["PL"] }),
      }),
    );
  });

  it("clamps final-step URL entry to add-keywords when the project has no keywords", async () => {
    mocks.getKeywordCount.mockResolvedValue(0);

    await expect(
      OnboardingPage({
        searchParams: Promise.resolve({ projectId: "prj_1", step: "4" }),
      }),
    ).rejects.toThrow("redirect:/onboarding?step=3");

    expect(redirect).toHaveBeenCalledWith(
      "/onboarding?step=3&projectId=prj_1&loc=US&device=mobile",
    );
  });

  it("normalizes loc keys, verifies city rows, and keeps country as a legacy alias", async () => {
    mocks.getKeywordCount.mockResolvedValue(0);
    mocks.existingOnboardingPlaceLocationKeys.mockResolvedValue(new Set(["US/Texas/Austin"]));

    await expect(
      OnboardingPage({
        searchParams: Promise.resolve({
          country: "Poland",
          loc: ["US/Texas/Austin", "US/Nowhere"],
          projectId: "prj_1",
          step: "4",
        }),
      }),
    ).rejects.toThrow("redirect:/onboarding?step=3");

    expect(redirect).toHaveBeenCalledWith(
      "/onboarding?step=3&projectId=prj_1&loc=US%2FTexas%2FAustin&loc=PL&device=mobile",
    );
  });

  it("allows providerless final-step URL entry once keywords exist", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);

    await expect(
      OnboardingPage({
        searchParams: Promise.resolve({ projectId: "prj_1", step: "4" }),
      }),
    ).resolves.toBeTruthy();

    expect(redirect).not.toHaveBeenCalled();
  });

  it("loads persisted project timezone into initialProject on resume", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getRequestProjectDefaults.mockResolvedValue({ timezone: "Europe/Madrid" });

    const page = await OnboardingPage({
      searchParams: Promise.resolve({ projectId: "prj_1", step: "4" }),
    });
    render(page);

    expect(mocks.wizard).toHaveBeenCalledWith(
      expect.objectContaining({
        initialProject: expect.not.objectContaining({ defaults: expect.anything() }),
      }),
    );
    expect(mocks.wizard.mock.calls.at(-1)?.[0]).toMatchObject({
      initialProject: { timezone: "Europe/Madrid" },
    });
  });

  it("falls back to UTC for initialProject.timezone when the project has no defaults", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.getRequestProjectDefaults.mockResolvedValue(null);

    const page = await OnboardingPage({
      searchParams: Promise.resolve({ projectId: "prj_1", step: "4" }),
    });
    render(page);

    expect(mocks.wizard).toHaveBeenCalledWith(
      expect.objectContaining({
        initialProject: expect.objectContaining({ timezone: "UTC" }),
      }),
    );
  });

  it("passes only public ranked-keyword connection IDs to the wizard", async () => {
    mocks.getKeywordCount.mockResolvedValue(2);
    mocks.listEligibleRankedKeywordConnections.mockResolvedValue([
      {
        id: "conn_a00000000000000000000000",
        label: "DataForSEO",
        provider: "dataforseo",
      },
    ]);

    const page = await OnboardingPage({
      searchParams: Promise.resolve({ projectId: "prj_1", step: "4" }),
    });
    render(page);

    expect(mocks.wizard).toHaveBeenCalledWith(
      expect.objectContaining({
        rankedKeywordConnections: [
          expect.objectContaining({ id: "conn_a00000000000000000000000" }),
        ],
      }),
    );
  });

  it.each(["connection_1", "key_a00000000000000000000000"])(
    "fails closed for ranked-keyword connection ID %s",
    async (id) => {
      mocks.getKeywordCount.mockResolvedValue(2);
      mocks.listEligibleRankedKeywordConnections.mockResolvedValue([
        { id, label: "DataForSEO", provider: "dataforseo" },
      ]);

      await expect(
        OnboardingPage({
          searchParams: Promise.resolve({ projectId: "prj_1", step: "4" }),
        }),
      ).rejects.toMatchObject({ code: "invalid_public_id" });
      expect(mocks.wizard).not.toHaveBeenCalled();
    },
  );
});
