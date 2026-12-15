import { RankRunPreviewError } from "@/components/rank-runs/useRunPreflight";
import {
  backlinksFeatureTestMessages,
  domainOverviewFeatureTestMessages,
  researchFeatureTestMessages,
} from "@/i18n/test-support/feature-test-messages";
import {
  generalSettingsFeatureTestMessages,
  renderWithFeatureMessages,
  sharedControlTestMessages,
  shellFeatureTestMessages,
} from "@/i18n/test-support/render-with-feature-messages";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import projectSiteAuditMessages from "@/messages/core/en/project-site-audit.json";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectsOverviewClient } from "./ProjectsOverviewClient";

const readProjectDomainVerificationMock = vi.fn();
const previewRankCheckRunMock = vi.fn();
const readQuickSiteAuditContextMock = vi.fn();
const readQuickDomainOverviewContextMock = vi.fn();
const readQuickBacklinksContextMock = vi.fn();
const readProjectOverviewScheduleMock = vi.fn();
const saveProjectOverviewScheduleMock = vi.fn();

vi.mock("@/lib/actions/domain-verification", () => ({
  checkProjectDomainVerification: vi.fn(),
  detectProjectDnsProvider: vi.fn().mockResolvedValue(null),
  detectProjectDomainConnect: vi.fn().mockResolvedValue(null),
  readProjectDomainVerification: (...args: unknown[]) => readProjectDomainVerificationMock(...args),
  startProjectDomainConnect: vi.fn(),
  startProjectDomainVerification: vi.fn(),
}));

vi.mock("@/lib/actions/rank-check-run-launch", () => ({
  launchRankCheckRunAction: vi.fn(),
}));

vi.mock("@/lib/actions/project-quick-check", () => ({
  readQuickSiteAuditContextAction: (...args: unknown[]) => readQuickSiteAuditContextMock(...args),
  readQuickDomainOverviewContextAction: (...args: unknown[]) =>
    readQuickDomainOverviewContextMock(...args),
  readQuickBacklinksContextAction: (...args: unknown[]) => readQuickBacklinksContextMock(...args),
}));

vi.mock("@/lib/actions/site-audit", () => ({
  listActiveSiteAuditsAction: vi.fn().mockResolvedValue([]),
  runSiteAuditAction: vi.fn(),
}));

vi.mock("@/lib/actions/domain-overview", () => ({
  analyzeDomainOverviewAction: vi.fn().mockResolvedValue({ ok: false, reason: "no_source" }),
}));

vi.mock("@/lib/actions/backlinks", () => ({
  analyzeBacklinksAction: vi.fn().mockResolvedValue({ ok: false, reason: "no_source" }),
}));

vi.mock("@/lib/actions/project-overview-schedule", () => ({
  readProjectOverviewScheduleAction: (...args: unknown[]) =>
    readProjectOverviewScheduleMock(...args),
  saveProjectOverviewScheduleAction: (...args: unknown[]) =>
    saveProjectOverviewScheduleMock(...args),
}));

vi.mock("@/components/rank-runs/useRunPreflight", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/rank-runs/useRunPreflight")>();
  return {
    ...actual,
    cancelOverlappingRunFromApp: vi.fn(),
    previewRankCheckRunFromApp: (...args: unknown[]) => previewRankCheckRunMock(...args),
  };
});

const projectsOverviewMessages = {
  ...sharedControlTestMessages,
  ...shellFeatureTestMessages,
  ...generalSettingsFeatureTestMessages,
  ...projectSiteAuditMessages,
  ...domainOverviewFeatureTestMessages,
  ...backlinksFeatureTestMessages,
  ...researchFeatureTestMessages,
};

function renderWithMessages(ui: ReactElement) {
  return renderWithFeatureMessages(ui, { messages: projectsOverviewMessages });
}

function makeProject(overrides: Partial<ProjectOverviewItem> = {}): ProjectOverviewItem {
  return {
    publicId: "prj_a00000000000000000000001",
    name: "Acme",
    domain: "acme.dev",
    createdAt: "2026-12-01T10:00:00.000Z",
    role: "owner",
    domainVerified: true,
    frozen: false,
    isDefault: true,
    isSample: false,
    hasAnyData: true,
    siteAudit: { healthScore: 94, pages: 120, partial: false, errors: 7, warnings: 14 },
    domainRating: 48,
    drSeries: [42, 44, 46, 48],
    backlinks: {
      referringDomains: 312,
      referringDomainsDelta: 18,
      backlinksTotal: 1400,
      domainRank: 48,
      series: [280, 294, 301, 312],
    },
    domainOverview: {
      organicTraffic: 2540,
      organicTrafficDelta: 210,
      organicKeywords: 840,
      organicKeywordsDelta: 45,
      trafficSeries: [2100, 2240, 2390, 2540],
      keywordsSeries: [750, 780, 810, 840],
    },
    tracked: {
      total: 25,
      checked: 25,
      top3: 4,
      top4_10: 9,
      top11_20: 7,
      pos21Plus: 5,
      improved: 6,
      declined: 2,
      avgPosition: 9.4,
      lastCheckedAt: "2026-12-08T10:00:00.000Z",
    },
    gsc: {
      connected: true,
      clicks: 1240,
      clicksDelta: 95,
      impressions: 32000,
      impressionsDelta: 4200,
      ctr: 3.9,
      ctrDelta: 0.4,
      avgPosition: 11.2,
      positionDelta: 1.1,
      clicksSeries: [100, 115, 130],
      impressionsSeries: [2500, 2700, 2900],
      ctrSeries: [3.4, 3.7, 3.9],
      positionSeries: [12.3, 11.8, 11.2],
    },
    ...overrides,
  };
}

describe("ProjectsOverviewClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readProjectDomainVerificationMock.mockResolvedValue({
      canEdit: true,
      gscInstallHref: null,
      providersHref: "/app/prj_a00000000000000000000002/providers",
      verification: null,
    });
  });

  it("renders populated project metrics with sparklines and opens verification modal for frozen projects", async () => {
    const populated = makeProject();
    const frozenProject = makeProject({
      publicId: "prj_a00000000000000000000002",
      name: "New Site",
      domain: "newsite.dev",
      createdAt: "2026-12-09T10:00:00.000Z",
      domainVerified: false,
      frozen: true,
      isDefault: false,
      hasAnyData: false,
      siteAudit: null,
      domainRating: null,
      drSeries: [],
      backlinks: null,
      domainOverview: null,
      tracked: {
        total: 0,
        checked: 0,
        top3: 0,
        top4_10: 0,
        top11_20: 0,
        pos21Plus: 0,
        improved: 0,
        declined: 0,
        avgPosition: null,
        lastCheckedAt: null,
      },
      gsc: {
        connected: false,
        clicks: null,
        clicksDelta: null,
        impressions: null,
        impressionsDelta: null,
        ctr: null,
        ctrDelta: null,
        avgPosition: null,
        positionDelta: null,
        clicksSeries: [],
        impressionsSeries: [],
        ctrSeries: [],
        positionSeries: [],
      },
    });

    renderWithMessages(
      <ProjectsOverviewClient
        canCreateProject
        isCloud
        projectLimit={null}
        projects={[populated, frozenProject]}
      />,
    );

    const populatedCard = screen.getByTestId(`project-card-${populated.publicId}`);
    expect(within(populatedCard).getByText("Verified")).toBeInTheDocument();
    expect(within(populatedCard).getByText("94")).toBeInTheDocument();
    expect(within(populatedCard).getByText("48")).toBeInTheDocument();
    expect(within(populatedCard).getByText("312")).toBeInTheDocument();
    expect(within(populatedCard).getByText("2.5K")).toBeInTheDocument();
    expect(within(populatedCard).getByText("840")).toBeInTheDocument();
    expect(within(populatedCard).getByRole("link", { name: /Domain Rating/ })).toHaveAttribute(
      "href",
      `/app/${populated.publicId}/dashboard#domain-rating`,
    );
    expect(within(populatedCard).getByRole("link", { name: /Referring domains/ })).toHaveAttribute(
      "href",
      `/app/${populated.publicId}/backlinks`,
    );
    expect(populatedCard.querySelectorAll("svg path").length).toBeGreaterThanOrEqual(4);

    const frozenCard = screen.getByTestId(`project-card-${frozenProject.publicId}`);
    expect(within(frozenCard).getByText("Frozen")).toBeInTheDocument();
    expect(within(frozenCard).queryByText("Unverified")).not.toBeInTheDocument();
    const verifyButton = within(frozenCard).getByRole("button", {
      name: "Verify ownership of your website",
    });
    fireEvent.click(verifyButton);

    const dialog = await screen.findByRole("dialog", { name: "Domain verification" });
    await waitFor(() =>
      expect(readProjectDomainVerificationMock).toHaveBeenCalledWith({
        projectId: frozenProject.publicId,
        returnPath: `/app/projects?verifyProject=${encodeURIComponent(frozenProject.publicId)}`,
      }),
    );
    expect(await within(dialog).findByRole("button", { name: "Use DNS TXT" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Use Search Console" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close modal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(within(populatedCard).getByRole("button", { name: "Project actions" }));
    expect(screen.getByRole("menuitem", { name: "Rank check" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Site Audit" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Domain Overview" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Backlinks" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Project settings" })).toBeInTheDocument();

    previewRankCheckRunMock.mockRejectedValueOnce(new Error("unavailable"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rank check" }));

    await waitFor(() =>
      expect(previewRankCheckRunMock).toHaveBeenCalledWith({
        depth: 100,
        projectId: populated.publicId,
        spec: { kind: "all", v: 1 },
      }),
    );
    const rankCheckDialog = await screen.findByRole("dialog", { name: "Rank check" });
    expect(await within(rankCheckDialog).findByRole("alert")).toBeInTheDocument();
    expect(
      within(rankCheckDialog).getByRole("link", { name: "Open Rank Tracker" }),
    ).toHaveAttribute("href", `/app/${populated.publicId}/rank-tracker`);
  });

  it("switches tabs and filters/sorts projects", () => {
    const acme = makeProject({ name: "Acme", domain: "acme.dev" });
    const beta = makeProject({
      publicId: "prj_a00000000000000000000003",
      name: "Beta",
      domain: "beta.dev",
      gsc: {
        connected: false,
        clicks: null,
        clicksDelta: null,
        impressions: null,
        impressionsDelta: null,
        ctr: null,
        ctrDelta: null,
        avgPosition: null,
        positionDelta: null,
        clicksSeries: [],
        impressionsSeries: [],
        ctrSeries: [],
        positionSeries: [],
      },
    });

    renderWithMessages(
      <ProjectsOverviewClient
        canCreateProject
        isCloud
        projectLimit={null}
        projects={[acme, beta]}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Rank Tracker" }));
    expect(screen.queryByRole("link", { name: "Open Rank Tracker" })).not.toBeInTheDocument();
    const acmeCard = screen.getByTestId(`project-card-${acme.publicId}`);
    expect(within(acmeCard).getByRole("link", { name: "Open" })).toHaveAttribute(
      "href",
      `/app/${acme.publicId}/rank-tracker`,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Search Console" }));
    expect(within(acmeCard).getByRole("link", { name: "Open" })).toHaveAttribute(
      "href",
      `/app/${acme.publicId}/search-console`,
    );
    expect(within(acmeCard).getByText("1.2K")).toBeInTheDocument();
    expect(within(acmeCard).getByText("+95")).toBeInTheDocument();
    expect(within(acmeCard).getByText("32K")).toBeInTheDocument();
    expect(within(acmeCard).getByText("+4.2K")).toBeInTheDocument();
    expect(within(acmeCard).getByText("3.9%")).toBeInTheDocument();
    expect(within(acmeCard).getByText("+0.4pp")).toBeInTheDocument();
    expect(within(acmeCard).getByText("#11.2")).toBeInTheDocument();
    expect(within(acmeCard).getByText("▲1.1")).toBeInTheDocument();
    expect(acmeCard.querySelectorAll("svg path").length).toBeGreaterThanOrEqual(4);
    expect(screen.getByRole("link", { name: "Connect Search Console" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sort projects" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "A to Z" }));
    const headings = screen.getAllByTestId(/^project-card-/);
    expect(headings[0]).toHaveAttribute("data-testid", `project-card-${acme.publicId}`);
    expect(headings[1]).toHaveAttribute("data-testid", `project-card-${beta.publicId}`);

    fireEvent.change(screen.getByPlaceholderText("Filter projects..."), {
      target: { value: "beta" },
    });
    expect(screen.queryByText("Acme")).not.toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
  });

  it("handles sample/payment preview errors and launches quick-run modals for Site Audit, Domain Overview, and Backlinks", async () => {
    const sample = makeProject({
      publicId: "prj_a00000000000000000000010",
      name: "Sample",
      domain: "linear.app",
      isSample: true,
    });
    const own = makeProject({
      publicId: "prj_a00000000000000000000011",
      name: "Own Site",
      domain: "acme.dev",
      isSample: false,
    });

    readQuickSiteAuditContextMock.mockResolvedValue({
      allowance: null,
      canRun: true,
      domain: "acme.dev",
      maxPages: 15,
      verification: null,
      workerEnabled: false,
    });
    readQuickDomainOverviewContextMock.mockResolvedValue({
      cacheTtlSeconds: 604800,
      catalogScopes: [],
      competitorDomains: [],
      costContext: { capCents: 1000, spentCents: 0 },
      defaultScope: null,
      defaultTarget: "acme.dev",
      providerStatus: "no_provider",
      recentTargets: [],
      supportingProviders: ["DataForSEO"],
      trackedScopes: [],
    });
    readQuickBacklinksContextMock.mockResolvedValue({
      cacheTtlSeconds: 604800,
      costContext: { capCents: 1000, spentCents: 0 },
      defaultTarget: "acme.dev",
      providerStatus: "no_provider",
      providers: [],
      recentTargets: [],
      supportingProviders: ["DataForSEO"],
    });

    renderWithMessages(
      <ProjectsOverviewClient
        canCreateProject
        isCloud
        projectLimit={null}
        projects={[sample, own]}
      />,
    );

    const sampleCard = screen.getByTestId(`project-card-${sample.publicId}`);
    expect(within(sampleCard).getByRole("link", { name: /Domain Rating/ })).toHaveAttribute(
      "href",
      `/app/${sample.publicId}/backlinks`,
    );
    fireEvent.click(within(sampleCard).getByRole("button", { name: "Project actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rank check" }));
    const sampleDialog = await screen.findByRole("dialog", { name: "Rank check" });
    expect(
      within(sampleDialog).getByText(/Sample projects don't run real checks/i),
    ).toBeInTheDocument();
    expect(previewRankCheckRunMock).not.toHaveBeenCalled();
    fireEvent.click(within(sampleDialog).getByRole("button", { name: "Close modal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const ownCard = screen.getByTestId(`project-card-${own.publicId}`);
    previewRankCheckRunMock.mockRejectedValueOnce(
      new RankRunPreviewError({
        status: 409,
        code: "provider_unavailable",
        detailCode: "payment_unavailable",
      }),
    );
    fireEvent.click(within(ownCard).getByRole("button", { name: "Project actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rank check" }));
    const paymentDialog = await screen.findByRole("dialog", { name: "Rank check" });
    expect(await within(paymentDialog).findByRole("alert")).toHaveTextContent(
      "Pricing is not available for this project's provider connection right now.",
    );
    expect(within(paymentDialog).getByRole("link", { name: "Open Providers" })).toHaveAttribute(
      "href",
      `/app/${own.publicId}/providers`,
    );
    fireEvent.click(within(paymentDialog).getByRole("button", { name: "Close modal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(within(ownCard).getByRole("button", { name: "Project actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Site Audit" }));
    const siteAuditDialog = await screen.findByRole("dialog", { name: "Site Audit" });
    await waitFor(() =>
      expect(readQuickSiteAuditContextMock).toHaveBeenCalledWith({ projectId: own.publicId }),
    );
    expect(
      await within(siteAuditDialog).findByRole("button", { name: "Run audit" }),
    ).toBeInTheDocument();
    fireEvent.click(within(siteAuditDialog).getByRole("button", { name: "Close modal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(within(ownCard).getByRole("button", { name: "Project actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Domain Overview" }));
    const domainDialog = await screen.findByRole("dialog", { name: "Domain Overview" });
    await waitFor(() =>
      expect(readQuickDomainOverviewContextMock).toHaveBeenCalledWith({ projectId: own.publicId }),
    );
    expect(
      await within(domainDialog).findByRole("link", { name: "Open Providers" }),
    ).toHaveAttribute("href", `/app/${own.publicId}/providers`);
    fireEvent.click(within(domainDialog).getByRole("button", { name: "Close modal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(within(ownCard).getByRole("button", { name: "Project actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Backlinks" }));
    const backlinksDialog = await screen.findByRole("dialog", { name: "Backlinks" });
    await waitFor(() =>
      expect(readQuickBacklinksContextMock).toHaveBeenCalledWith({ projectId: own.publicId }),
    );
    expect(
      await within(backlinksDialog).findByRole("link", { name: "Open Providers" }),
    ).toHaveAttribute("href", `/app/${own.publicId}/providers`);
  });

  it("opens Refresh schedule modal from card menu and saves updated schedule", async () => {
    const own = makeProject();
    readProjectOverviewScheduleMock.mockResolvedValue({
      projectId: own.publicId,
      domain: own.domain,
      isCloud: false,
      isVerified: false,
      isPaid: false,
      siteAuditWorkerReady: true,
      policy: {
        enabled: true,
        allowProjectOptIn: true,
        cloudFreeVerifiedCadence: "monthly",
        cloudPaidVerifiedCadence: "weekly",
        cloudOwnerDailyCap: 5,
        defaultSiteAuditMaxPages: 25,
      },
      schedule: {
        domainOverviewCadence: "inherit",
        backlinksCadence: "off",
        siteAuditCadence: "off",
        siteAuditMaxPages: null,
        lastDomainOverviewAt: null,
        lastBacklinksAt: null,
        lastSiteAuditAt: null,
        lastStatus: null,
        lastErrorCode: null,
      },
    });
    saveProjectOverviewScheduleMock.mockResolvedValue({ ok: true });

    renderWithMessages(
      <ProjectsOverviewClient
        canCreateProject={true}
        isCloud={false}
        projectLimit={null}
        projects={[own]}
      />,
    );

    const ownCard = screen.getByTestId(`project-card-${own.publicId}`);
    fireEvent.click(within(ownCard).getByRole("button", { name: "Project actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Refresh schedule" }));

    const dialog = await screen.findByRole("dialog", { name: "Refresh schedule" });
    await waitFor(() =>
      expect(readProjectOverviewScheduleMock).toHaveBeenCalledWith({ projectId: own.publicId }),
    );
    expect(within(dialog).getByText("$0.00 / mo")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Backlinks" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Monthly" }));
    expect(within(dialog).getByText("~$0.05 / mo")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Save schedule" }));
    await waitFor(() => {
      expect(saveProjectOverviewScheduleMock).toHaveBeenCalledWith({
        projectId: own.publicId,
        domainOverviewCadence: "inherit",
        backlinksCadence: "monthly",
        siteAuditCadence: "off",
        siteAuditMaxPages: null,
      });
    });
  });

  it("renders a compact borderless Partial badge when site audit is partial", () => {
    const partialProject = makeProject({
      siteAudit: { healthScore: 100, pages: 5, partial: true, errors: 0, warnings: 0 },
    });

    renderWithMessages(
      <ProjectsOverviewClient
        canCreateProject={false}
        isCloud
        projectLimit={null}
        projects={[partialProject]}
      />,
    );

    const badge = screen.getByText("Partial");
    expect(badge).toHaveClass("rounded", "bg-yellow/15", "text-yellow-text");
    expect(badge).not.toHaveClass("uppercase", "rounded-full");
  });
});
