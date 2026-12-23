import { DEFAULT_OVERVIEW_REFRESH_POLICY } from "@/lib/project-overview-refresh/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  deploymentModeMock,
  getActionActorMock,
  isProjectDomainVerifiedMock,
  projectFindUniqueOrThrowMock,
  readPolicyMock,
  recordAppActionMock,
  requireProjectScopeMock,
  resolveOwnersPaidMock,
  revalidatePathMock,
  siteAuditWorkerAvailableMock,
  transactionMock,
  upsertMock,
  writeAuditMock,
} = vi.hoisted(() => ({
  deploymentModeMock: vi.fn(),
  getActionActorMock: vi.fn(),
  isProjectDomainVerifiedMock: vi.fn(),
  projectFindUniqueOrThrowMock: vi.fn(),
  readPolicyMock: vi.fn(),
  recordAppActionMock: vi.fn(),
  requireProjectScopeMock: vi.fn(),
  resolveOwnersPaidMock: vi.fn(),
  revalidatePathMock: vi.fn(),
  siteAuditWorkerAvailableMock: vi.fn(),
  transactionMock: vi.fn(),
  upsertMock: vi.fn(),
  writeAuditMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/lib/actions/_shared", () => ({
  getActionActor: getActionActorMock,
  requireProjectScope: requireProjectScopeMock,
}));
vi.mock("@/lib/activity/app-mutation", () => ({
  recordAppAction: recordAppActionMock,
}));
vi.mock("@/lib/auth/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/deployment/deployment", () => ({
  deploymentMode: deploymentModeMock,
}));
vi.mock("@/lib/domain-verification/status", () => ({
  isProjectDomainVerified: isProjectDomainVerifiedMock,
}));
vi.mock("@/lib/operations/access-extension", () => ({
  resolveOwnersPaidCoverage: resolveOwnersPaidMock,
}));
vi.mock("@/lib/project-overview-refresh/policy", () => ({
  readOverviewRefreshPolicy: readPolicyMock,
}));
vi.mock("@/lib/site-audit/worker-config", () => ({
  siteAuditWorkerAvailable: siteAuditWorkerAvailableMock,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    project: { findUniqueOrThrow: projectFindUniqueOrThrowMock },
    $transaction: transactionMock,
  },
}));

import {
  readProjectOverviewScheduleAction,
  saveProjectOverviewScheduleAction,
} from "./project-overview-schedule";

describe("project overview schedule actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deploymentModeMock.mockReturnValue("self-host");
    isProjectDomainVerifiedMock.mockResolvedValue(false);
    getActionActorMock.mockResolvedValue({ id: "usr_1", email: "demo@acme.dev" });
    requireProjectScopeMock.mockResolvedValue({
      id: "prj_internal_1",
      publicId: "prj_public_1",
      domain: "acme.dev",
    });
    projectFindUniqueOrThrowMock.mockResolvedValue({
      id: "prj_internal_1",
      publicId: "prj_public_1",
      domain: "acme.dev",
      ownerId: "usr_1",
      overviewSchedule: null,
    });
    readPolicyMock.mockResolvedValue(DEFAULT_OVERVIEW_REFRESH_POLICY);
    siteAuditWorkerAvailableMock.mockResolvedValue(true);
    resolveOwnersPaidMock.mockResolvedValue(new Set());
    upsertMock.mockResolvedValue({});
    writeAuditMock.mockResolvedValue(undefined);
    transactionMock.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ projectOverviewSchedule: { upsert: upsertMock } }),
    );
  });

  it("reads default schedule snapshot when no row exists", async () => {
    const result = await readProjectOverviewScheduleAction({ projectId: "prj_public_1" });
    expect(result.schedule).toMatchObject({
      domainOverviewCadence: "inherit",
      backlinksCadence: "off",
      siteAuditCadence: "off",
      siteAuditMaxPages: null,
    });
    expect(result.siteAuditWorkerReady).toBe(true);
  });

  it("reports a verified domain on Cloud from its verification record", async () => {
    deploymentModeMock.mockReturnValue("cloud");
    isProjectDomainVerifiedMock.mockResolvedValue(true);
    const result = await readProjectOverviewScheduleAction({ projectId: "prj_public_1" });
    expect(isProjectDomainVerifiedMock).toHaveBeenCalledWith("prj_internal_1", "acme.dev");
    expect(result.isVerified).toBe(true);
  });

  it("persists schedule and records audit entry on save", async () => {
    const result = await saveProjectOverviewScheduleAction({
      projectId: "prj_public_1",
      domainOverviewCadence: "weekly",
      backlinksCadence: "monthly",
      siteAuditCadence: "weekly",
      siteAuditMaxPages: 30,
    });

    expect(result.ok).toBe(true);
    expect(upsertMock).toHaveBeenCalledWith({
      where: { projectId: "prj_internal_1" },
      create: {
        projectId: "prj_internal_1",
        domainOverviewCadence: "weekly",
        backlinksCadence: "monthly",
        siteAuditCadence: "weekly",
        siteAuditMaxPages: 30,
      },
      update: {
        domainOverviewCadence: "weekly",
        backlinksCadence: "monthly",
        siteAuditCadence: "weekly",
        siteAuditMaxPages: 30,
        siteAuditPausedReason: null,
        siteAuditPauseNotifiedAt: null,
      },
    });
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "settings.overview_schedule.update",
        projectId: "prj_internal_1",
        targetId: "prj_public_1",
      }),
      expect.anything(),
    );
    expect(recordAppActionMock).toHaveBeenCalledTimes(1);
    expect(revalidatePathMock).toHaveBeenCalledWith("/app/projects");
  });

  it("rejects opt-in schedules when policy disables project opt-in", async () => {
    readPolicyMock.mockResolvedValue({
      ...DEFAULT_OVERVIEW_REFRESH_POLICY,
      allowProjectOptIn: false,
    });

    const result = await saveProjectOverviewScheduleAction({
      projectId: "prj_public_1",
      domainOverviewCadence: "inherit",
      backlinksCadence: "monthly",
      siteAuditCadence: "off",
      siteAuditMaxPages: null,
    });

    expect(result).toEqual({ ok: false, reason: "opt_in_disabled" });
    expect(upsertMock).not.toHaveBeenCalled();
  });
});
