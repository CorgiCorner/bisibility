import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OVERVIEW_REFRESH_POLICY } from "./schema";

const {
  analyzeBacklinksMock,
  analyzeDomainOverviewMock,
  createSiteAuditRunMock,
  deploymentModeMock,
  ensureVerifiedMock,
  projectFindUniqueMock,
  readPolicyMock,
  resolveOwnersPaidMock,
  scheduleUpdateMock,
  siteAuditWorkerAvailableMock,
} = vi.hoisted(() => ({
  analyzeBacklinksMock: vi.fn(),
  analyzeDomainOverviewMock: vi.fn(),
  createSiteAuditRunMock: vi.fn(),
  deploymentModeMock: vi.fn(),
  ensureVerifiedMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  readPolicyMock: vi.fn(),
  resolveOwnersPaidMock: vi.fn(),
  scheduleUpdateMock: vi.fn(),
  siteAuditWorkerAvailableMock: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    project: { findUnique: projectFindUniqueMock },
    projectOverviewSchedule: { update: scheduleUpdateMock },
  },
}));
vi.mock("@/lib/deployment/deployment", () => ({
  deploymentMode: deploymentModeMock,
}));
vi.mock("./policy", () => ({
  readOverviewRefreshPolicy: readPolicyMock,
}));
vi.mock("@/lib/operations/access-extension", () => ({
  ensureVerifiedDomainOverviewSnapshot: ensureVerifiedMock,
  resolveOwnersPaidCoverage: resolveOwnersPaidMock,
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

import { refreshProjectOverview } from "./runner";

const NOW = new Date("2026-12-10T10:00:00Z");

describe("refreshProjectOverview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readPolicyMock.mockResolvedValue(DEFAULT_OVERVIEW_REFRESH_POLICY);
    deploymentModeMock.mockReturnValue("cloud");
    resolveOwnersPaidMock.mockResolvedValue(new Set<string>());
    siteAuditWorkerAvailableMock.mockResolvedValue(true);
    ensureVerifiedMock.mockResolvedValue({ status: "fetched" });
    analyzeDomainOverviewMock.mockResolvedValue({ ok: true });
    analyzeBacklinksMock.mockResolvedValue({ ok: true });
    createSiteAuditRunMock.mockResolvedValue({ id: "aud_1" });
    scheduleUpdateMock.mockResolvedValue({});
  });

  it("uses plan-included snapshot refresh for Cloud verified domain with inherit schedule", async () => {
    projectFindUniqueMock.mockResolvedValue({
      id: "prj_1",
      domain: "example.com",
      domainVerifiedAt: new Date("2026-11-01T00:00:00Z"),
      ownerId: "usr_1",
      isSample: false,
      writeMode: "active",
      owner: { deactivatedAt: null },
      overviewSchedule: null,
      locations: [],
    });

    const result = await refreshProjectOverview("prj_1", NOW);
    expect(result).toEqual({ status: "succeeded" });
    expect(ensureVerifiedMock).toHaveBeenCalledWith({
      projectId: "prj_1",
      method: "scheduled",
      ttlMs: 30 * 24 * 60 * 60 * 1000,
    });
    expect(analyzeDomainOverviewMock).not.toHaveBeenCalled();
  });

  it("runs opt-in Domain Overview, Backlinks, and Site Audit in OSS mode when due", async () => {
    deploymentModeMock.mockReturnValue("self-host");
    projectFindUniqueMock.mockResolvedValue({
      id: "prj_2",
      domain: "example.org",
      domainVerifiedAt: null,
      ownerId: "usr_2",
      isSample: false,
      writeMode: "active",
      owner: { deactivatedAt: null },
      overviewSchedule: {
        id: "sched_2",
        domainOverviewCadence: "weekly",
        backlinksCadence: "monthly",
        siteAuditCadence: "weekly",
        siteAuditMaxPages: 40,
        lastDomainOverviewAt: null,
        lastBacklinksAt: null,
        lastSiteAuditAt: null,
      },
      locations: [{ countryCode: "PL", kind: "country", primaryGeoCode: 2616, languageCode: "pl" }],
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
      domain: "example.net",
      domainVerifiedAt: null,
      ownerId: "usr_3",
      isSample: false,
      writeMode: "active",
      owner: { deactivatedAt: null },
      overviewSchedule: {
        id: "sched_3",
        domainOverviewCadence: "weekly",
        backlinksCadence: "off",
        siteAuditCadence: "off",
        siteAuditMaxPages: null,
        lastDomainOverviewAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000),
        lastBacklinksAt: null,
        lastSiteAuditAt: null,
      },
      locations: [],
    });

    const result = await refreshProjectOverview("prj_3", NOW);
    expect(result).toEqual({ status: "skipped", reason: "not_due" });
    expect(analyzeDomainOverviewMock).not.toHaveBeenCalled();
    expect(scheduleUpdateMock).not.toHaveBeenCalled();
  });
});
