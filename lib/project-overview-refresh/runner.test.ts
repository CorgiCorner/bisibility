import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OVERVIEW_REFRESH_POLICY } from "./schema";

const {
  analyzeBacklinksMock,
  analyzeDomainOverviewMock,
  auditLogFindFirstMock,
  createSiteAuditRunMock,
  deploymentModeMock,
  ensureVerifiedMock,
  isProjectDomainVerifiedMock,
  projectFindUniqueMock,
  readPolicyMock,
  readSiteAuditPageLimitMock,
  resolveOwnersPaidMock,
  scheduleUpdateMock,
  sessionFindFirstMock,
  siteAuditRunCountMock,
  siteAuditWorkerAvailableMock,
} = vi.hoisted(() => ({
  analyzeBacklinksMock: vi.fn(),
  analyzeDomainOverviewMock: vi.fn(),
  auditLogFindFirstMock: vi.fn(),
  createSiteAuditRunMock: vi.fn(),
  deploymentModeMock: vi.fn(),
  ensureVerifiedMock: vi.fn(),
  isProjectDomainVerifiedMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  readPolicyMock: vi.fn(),
  readSiteAuditPageLimitMock: vi.fn(),
  resolveOwnersPaidMock: vi.fn(),
  scheduleUpdateMock: vi.fn(),
  sessionFindFirstMock: vi.fn(),
  siteAuditRunCountMock: vi.fn(),
  siteAuditWorkerAvailableMock: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    project: { findUnique: projectFindUniqueMock },
    projectOverviewSchedule: { update: scheduleUpdateMock },
    siteAuditRun: { count: siteAuditRunCountMock },
    session: { findFirst: sessionFindFirstMock },
    auditLog: { findFirst: auditLogFindFirstMock },
  },
}));
vi.mock("@/lib/site-audit/budget-extension", () => ({
  readSiteAuditPageLimit: readSiteAuditPageLimitMock,
}));
vi.mock("@/lib/deployment/deployment", () => ({
  deploymentMode: deploymentModeMock,
}));
vi.mock("@/lib/domain-verification/status", () => ({
  isProjectDomainVerified: isProjectDomainVerifiedMock,
}));
vi.mock("./policy", () => ({
  readOverviewRefreshPolicy: readPolicyMock,
}));
vi.mock("@/lib/operations/access-extension", () => ({
  resolveOwnersPaidCoverage: resolveOwnersPaidMock,
}));
vi.mock("@/lib/operations/verified-domain-snapshot-extension", () => ({
  ensureVerifiedDomainOverviewSnapshot: ensureVerifiedMock,
}));
vi.mock("@/lib/domain-overview/service", () => ({
  analyzeDomainOverview: analyzeDomainOverviewMock,
}));
vi.mock("@/lib/backlinks/service", () => ({
  analyzeBacklinks: analyzeBacklinksMock,
}));
vi.mock("@/lib/site-audit/worker-config", () => ({
  siteAuditWorkerAvailable: siteAuditWorkerAvailableMock,
}));
vi.mock("@/lib/site-audit/runs", () => ({
  createSiteAuditRun: createSiteAuditRunMock,
}));
vi.mock("@/lib/site-audit/notify", () => ({
  deliverSiteAuditPauseEmail: vi.fn(async () => undefined),
}));

import { refreshProjectOverview } from "./runner";

const NOW = new Date("2026-12-10T10:00:00Z");

describe("refreshProjectOverview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readPolicyMock.mockResolvedValue(DEFAULT_OVERVIEW_REFRESH_POLICY);
    deploymentModeMock.mockReturnValue("cloud");
    isProjectDomainVerifiedMock.mockResolvedValue(false);
    resolveOwnersPaidMock.mockResolvedValue(new Set<string>());
    siteAuditWorkerAvailableMock.mockResolvedValue(true);
    ensureVerifiedMock.mockResolvedValue({ status: "fetched" });
    analyzeDomainOverviewMock.mockResolvedValue({ ok: true });
    analyzeBacklinksMock.mockResolvedValue({ ok: true });
    createSiteAuditRunMock.mockResolvedValue({ id: "aud_1" });
    scheduleUpdateMock.mockResolvedValue({});
    siteAuditRunCountMock.mockResolvedValue(0);
    sessionFindFirstMock.mockResolvedValue({ updatedAt: NOW });
    auditLogFindFirstMock.mockResolvedValue({ createdAt: NOW });
    readSiteAuditPageLimitMock.mockResolvedValue(500);
  });

  it("uses plan-included snapshot refresh for Cloud verified domain with inherit schedule", async () => {
    isProjectDomainVerifiedMock.mockResolvedValue(true);
    projectFindUniqueMock.mockResolvedValue({
      id: "prj_1",
      publicId: "prj_pub_1",
      name: "Example",
      domain: "example.com",
      ownerId: "usr_1",
      isSample: false,
      writeMode: "active",
      updatedAt: NOW,
      owner: { deactivatedAt: null },
      overviewSchedule: null,
      markets: [],
    });

    const result = await refreshProjectOverview("prj_1", NOW);
    expect(result).toEqual({ status: "succeeded" });
    expect(isProjectDomainVerifiedMock).toHaveBeenCalledWith("prj_1", "example.com");
    expect(ensureVerifiedMock).toHaveBeenCalledWith({
      projectId: "prj_1",
      method: "scheduled",
      ttlMs: 30 * 24 * 60 * 60 * 1000,
    });
    expect(analyzeDomainOverviewMock).not.toHaveBeenCalled();
  });

  it("skips unverified Free weekly Site Audit without failure and auto-pauses after 60 days inactivity", async () => {
    deploymentModeMock.mockReturnValue("cloud");
    readSiteAuditPageLimitMock.mockResolvedValue(250);
    projectFindUniqueMock.mockResolvedValue({
      id: "prj_free_unverified",
      publicId: "prj_pub_u",
      name: "Unverified Free",
      domain: "free.example.com",
      ownerId: "usr_free",
      isSample: false,
      writeMode: "active",
      updatedAt: NOW,
      owner: { deactivatedAt: null },
      overviewSchedule: {
        id: "sched_u",
        domainOverviewCadence: "inherit",
        backlinksCadence: "off",
        siteAuditCadence: "weekly",
        siteAuditMaxPages: null,
        siteAuditPausedReason: null,
        siteAuditPauseNotifiedAt: null,
        lastDomainOverviewAt: null,
        lastBacklinksAt: null,
        lastSiteAuditAt: null,
      },
      markets: [],
    });
    await expect(refreshProjectOverview("prj_free_unverified", NOW)).resolves.toEqual({
      status: "skipped",
      reason: "not_due",
    });
    expect(createSiteAuditRunMock).not.toHaveBeenCalled();

    isProjectDomainVerifiedMock.mockResolvedValue(true);
    const ninetyDaysAgo = new Date(NOW.getTime() - 90 * 24 * 60 * 60 * 1000);
    sessionFindFirstMock.mockResolvedValue({ updatedAt: ninetyDaysAgo });
    auditLogFindFirstMock.mockResolvedValue(null);
    projectFindUniqueMock.mockResolvedValue({
      id: "prj_free_dormant",
      publicId: "prj_pub_d",
      name: "Dormant Free",
      domain: "dormant.example.com",
      ownerId: "usr_free",
      isSample: false,
      writeMode: "active",
      updatedAt: ninetyDaysAgo,
      owner: { deactivatedAt: null },
      overviewSchedule: {
        id: "sched_d",
        domainOverviewCadence: "off",
        backlinksCadence: "off",
        siteAuditCadence: "weekly",
        siteAuditMaxPages: 250,
        siteAuditPausedReason: null,
        siteAuditPauseNotifiedAt: null,
        lastDomainOverviewAt: null,
        lastBacklinksAt: null,
        lastSiteAuditAt: null,
      },
      markets: [],
    });
    await expect(refreshProjectOverview("prj_free_dormant", NOW)).resolves.toEqual({
      status: "skipped",
      reason: "not_due",
    });
    expect(createSiteAuditRunMock).not.toHaveBeenCalled();
    expect(scheduleUpdateMock).toHaveBeenCalledWith({
      where: { id: "sched_d" },
      data: {
        siteAuditCadence: "off",
        siteAuditPausedReason: "free_inactive_60d",
        siteAuditPauseNotifiedAt: NOW,
      },
    });
  });

  it("runs opt-in Domain Overview, Backlinks, and Site Audit in OSS mode when due", async () => {
    deploymentModeMock.mockReturnValue("self-host");
    projectFindUniqueMock.mockResolvedValue({
      id: "prj_2",
      publicId: "prj_pub_2",
      name: "OSS Example",
      domain: "example.org",
      ownerId: "usr_2",
      isSample: false,
      writeMode: "active",
      updatedAt: NOW,
      owner: { deactivatedAt: null },
      overviewSchedule: {
        id: "sched_2",
        domainOverviewCadence: "weekly",
        backlinksCadence: "monthly",
        siteAuditCadence: "weekly",
        siteAuditMaxPages: 40,
        siteAuditPausedReason: null,
        siteAuditPauseNotifiedAt: null,
        lastDomainOverviewAt: null,
        lastBacklinksAt: null,
        lastSiteAuditAt: null,
      },
      markets: [
        {
          location: {
            countryCode: "PL",
            kind: "country",
            primaryGeoCode: 2616,
            languageCode: "pl",
          },
        },
      ],
    });

    const result = await refreshProjectOverview("prj_2", NOW);
    expect(result).toEqual({ status: "succeeded" });
    expect(analyzeDomainOverviewMock).toHaveBeenCalledWith(
      { projectId: "prj_2", origin: { source: "worker" } },
      { target: "example.org", countryCode: "PL", languageCode: "pl", locationCode: 2616 },
    );
    expect(analyzeBacklinksMock).toHaveBeenCalledWith(
      { projectId: "prj_2", origin: { source: "worker" } },
      { target: "example.org", resultLimit: 100, mode: "as_is" },
    );
    expect(createSiteAuditRunMock).toHaveBeenCalledWith({
      projectId: "prj_2",
      actorId: null,
      domain: "example.org",
      target: "https://example.org/",
      requestedPages: 40,
    });
    expect(scheduleUpdateMock).toHaveBeenCalledWith({
      where: { id: "sched_2" },
      data: {
        lastDomainOverviewAt: NOW,
        lastBacklinksAt: NOW,
        lastSiteAuditAt: NOW,
        lastStatus: "ok",
        lastErrorCode: null,
      },
    });
  });

  it("skips checks whose interval has not elapsed", async () => {
    deploymentModeMock.mockReturnValue("self-host");
    projectFindUniqueMock.mockResolvedValue({
      id: "prj_3",
      publicId: "prj_pub_3",
      name: "Net Example",
      domain: "example.net",
      ownerId: "usr_3",
      isSample: false,
      writeMode: "active",
      updatedAt: NOW,
      owner: { deactivatedAt: null },
      overviewSchedule: {
        id: "sched_3",
        domainOverviewCadence: "weekly",
        backlinksCadence: "off",
        siteAuditCadence: "off",
        siteAuditMaxPages: null,
        siteAuditPausedReason: null,
        siteAuditPauseNotifiedAt: null,
        lastDomainOverviewAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000),
        lastBacklinksAt: null,
        lastSiteAuditAt: null,
      },
      markets: [],
    });

    const result = await refreshProjectOverview("prj_3", NOW);
    expect(result).toEqual({ status: "skipped", reason: "not_due" });
    expect(analyzeDomainOverviewMock).not.toHaveBeenCalled();
    expect(scheduleUpdateMock).not.toHaveBeenCalled();
  });
});
