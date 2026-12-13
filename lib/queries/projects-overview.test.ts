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
});
