import { encryptSecret } from "@/lib/providers/crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  agentReportFindManyMock,
  backlinkFindManyMock,
  domainOverviewFindManyMock,
  drFindManyMock,
  gscFindManyMock,
  keywordFindManyMock,
  listWorkspacesMock,
  metricPointsFindManyMock,
  projectFindManyMock,
  providerConnectionFindManyMock,
  verificationFindManyMock,
} = vi.hoisted(() => ({
  agentReportFindManyMock: vi.fn(),
  backlinkFindManyMock: vi.fn(),
  domainOverviewFindManyMock: vi.fn(),
  drFindManyMock: vi.fn(),
  gscFindManyMock: vi.fn(),
  keywordFindManyMock: vi.fn(),
  listWorkspacesMock: vi.fn(),
  metricPointsFindManyMock: vi.fn(),
  projectFindManyMock: vi.fn(),
  providerConnectionFindManyMock: vi.fn(),
  verificationFindManyMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/deployment", () => ({ deploymentMode: () => "self-host" }));
vi.mock("@/lib/operations/access-extension", () => ({
  resolveOwnersPaidCoverage: vi.fn(async () => new Set<string>()),
}));
vi.mock("./workspaces", () => ({ listWorkspaces: listWorkspacesMock }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    project: { findMany: projectFindManyMock },
    projectDomainVerification: { findMany: verificationFindManyMock },
    keyword: { findMany: keywordFindManyMock },
    domainOverviewSnapshot: { findMany: domainOverviewFindManyMock },
    backlinkSnapshot: { findMany: backlinkFindManyMock },
    domainRatingCheck: { findMany: drFindManyMock },
    agentReport: { findMany: agentReportFindManyMock },
    searchAnalyticsDaily: { findMany: gscFindManyMock },
    providerConnection: { findMany: providerConnectionFindManyMock },
    projectOverviewMetricPoint: { findMany: metricPointsFindManyMock },
  },
}));

import { getProjectOverviewSnapshot } from "./projects-overview";

describe("getProjectOverviewSnapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listWorkspacesMock.mockResolvedValue([
      {
        publicId: "prj_linear0000000000000001",
        name: "Linear",
        domain: "linear.app",
        role: "owner",
        isDefault: false,
        isSample: false,
      },
    ]);
    projectFindManyMock.mockResolvedValue([
      {
        id: "internal_1",
        ownerId: "usr_1",
        publicId: "prj_linear0000000000000001",
        createdAt: new Date("2026-12-01T00:00:00Z"),
      },
    ]);
    verificationFindManyMock.mockResolvedValue([]);
    keywordFindManyMock.mockResolvedValue([]);
    domainOverviewFindManyMock.mockResolvedValue([]);
    backlinkFindManyMock.mockResolvedValue([]);
    drFindManyMock.mockResolvedValue([{ projectId: "internal_1", rating: 64 }]);
    agentReportFindManyMock.mockResolvedValue([]);
    gscFindManyMock.mockResolvedValue([]);
    providerConnectionFindManyMock.mockResolvedValue([]);
    metricPointsFindManyMock.mockResolvedValue([]);
  });

  it.each([
    ["HTTPS://Example.org", "https://example.org/"],
    [
      "sc-creator-profile:example.com/channel/Creator",
      "sc-creator-profile:example.com/channel/Creator",
    ],
  ])("counts only the current property after switching to %s", async (stored, property) => {
    const projectId = "internal_1";
    providerConnectionFindManyMock.mockResolvedValueOnce([
      {
        projectId,
        credentialsEncrypted: encryptSecret(JSON.stringify({ login: stored })),
        status: "connected",
      },
    ]);
    const date = new Date();
    const rows = [
      {
        projectId,
        property: "sc-domain:example.com",
        clicks: 50,
        date,
        impressions: 100,
        position: 5,
      },
      { projectId, property, clicks: 8, date, impressions: 20, position: 3 },
      { projectId: "another_project", property, clicks: 100, date, impressions: 200, position: 8 },
    ];
    gscFindManyMock.mockImplementationOnce(async ({ where }) =>
      rows.filter(
        (row) =>
          where.OR?.some(
            (scope: { projectId: string; property: string }) =>
              row.projectId === scope.projectId && row.property === scope.property,
          ) ?? where.projectId.in.includes(row.projectId),
      ),
    );

    const result = await getProjectOverviewSnapshot("prj_linear0000000000000001" as never);
    expect(result?.gsc).toMatchObject({
      clicks: 8,
      clicksSeries: [8],
      connected: true,
      impressions: 20,
    });
    expect(gscFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ OR: [{ projectId, property }] }),
      }),
    );
  });

  it("returns snapshot for matching projectRef and null for unknown project", async () => {
    const found = await getProjectOverviewSnapshot("prj_linear0000000000000001" as never);
    expect(found).toMatchObject({
      publicId: "prj_linear0000000000000001",
      name: "Linear",
      domainRating: 64,
    });
    expect(projectFindManyMock).toHaveBeenCalledWith({
      where: { publicId: { in: ["prj_linear0000000000000001"] } },
      select: { id: true, ownerId: true, publicId: true, createdAt: true },
    });

    const missing = await getProjectOverviewSnapshot("prj_missing000000000000001" as never);
    expect(missing).toBeNull();
  });

  it("ignores competitor domain snapshots when computing project KPIs", async () => {
    domainOverviewFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        target: "competitor.example",
        scope: "root",
        overview: { etv: 9999, count: 888, pos1: 50, estimatedTrafficCostCents: 5000 },
        previousOverview: null,
        history: [],
      },
      {
        projectId: "internal_1",
        target: "linear.app",
        scope: "root",
        overview: { etv: 120, count: 15, pos1: 2, estimatedTrafficCostCents: 300 },
        previousOverview: null,
        history: [],
      },
    ]);
    backlinkFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        target: "competitor.example",
        targetScope: "site",
        summary: { referringDomainsTotal: 5000, backlinksTotal: 9000, domainRank: 90 },
        history: [],
      },
      {
        projectId: "internal_1",
        target: "linear.app",
        targetScope: "site",
        summary: { referringDomainsTotal: 42, backlinksTotal: 80, domainRank: 64 },
        history: [],
      },
    ]);

    const result = await getProjectOverviewSnapshot("prj_linear0000000000000001" as never);
    expect(result?.domainOverview?.organicTraffic).toBe(120);
    expect(result?.domainOverview?.organicKeywords).toBe(15);
    expect(result?.backlinks?.referringDomains).toBe(42);
  });

  it("rejects sibling subdomains and hides competitor fallback sparklines when no project snapshot exists", async () => {
    listWorkspacesMock.mockResolvedValueOnce([
      {
        publicId: "prj_linear0000000000000001",
        name: "Shop",
        domain: "shop.linear.app",
        role: "owner",
        isDefault: false,
        isSample: false,
      },
    ]);
    domainOverviewFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        target: "blog.linear.app",
        scope: "subdomain",
        overview: { etv: 500, count: 40 },
        previousOverview: null,
        history: [],
      },
    ]);
    backlinkFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        target: "blog.linear.app",
        targetScope: "site",
        summary: { referringDomainsTotal: 99, backlinksTotal: 200, domainRank: 55 },
        history: [],
      },
    ]);
    metricPointsFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        source: "backlinks",
        organicTraffic: null,
        organicKeywords: null,
        referringDomains: 80,
      },
      {
        projectId: "internal_1",
        source: "backlinks",
        organicTraffic: null,
        organicKeywords: null,
        referringDomains: 99,
      },
      {
        projectId: "internal_1",
        source: "domain_overview",
        organicTraffic: 300,
        organicKeywords: 25,
        referringDomains: null,
      },
      {
        projectId: "internal_1",
        source: "domain_overview",
        organicTraffic: 500,
        organicKeywords: 40,
        referringDomains: null,
      },
    ]);

    const result = await getProjectOverviewSnapshot("prj_linear0000000000000001" as never);
    expect(result?.domainOverview).toBeNull();
    expect(result?.backlinks).toBeNull();
  });

  it("ignores unattributed historical metric points even when a matching project snapshot has empty history", async () => {
    domainOverviewFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        target: "linear.app",
        scope: "root",
        overview: { etv: 120, count: 15, pos1: 2, estimatedTrafficCostCents: 300 },
        previousOverview: null,
        history: [],
      },
    ]);
    backlinkFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        target: "linear.app",
        targetScope: "site",
        summary: { referringDomainsTotal: 42, backlinksTotal: 80, domainRank: 64 },
        history: [],
      },
    ]);
    metricPointsFindManyMock.mockResolvedValueOnce([
      {
        projectId: "internal_1",
        source: "backlinks",
        organicTraffic: null,
        organicKeywords: null,
        referringDomains: 999,
      },
      {
        projectId: "internal_1",
        source: "domain_overview",
        organicTraffic: 8888,
        organicKeywords: 777,
        referringDomains: null,
      },
    ]);

    const result = await getProjectOverviewSnapshot("prj_linear0000000000000001" as never);
    expect(result?.backlinks).toMatchObject({ referringDomains: 42, series: [] });
    expect(result?.domainOverview).toMatchObject({
      organicTraffic: 120,
      organicKeywords: 15,
      trafficSeries: [],
      keywordsSeries: [],
    });
    expect(metricPointsFindManyMock).not.toHaveBeenCalled();
  });
});
