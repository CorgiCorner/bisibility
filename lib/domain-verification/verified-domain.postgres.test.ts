import { readProjectOverviewScheduleAction } from "@/lib/actions/project-overview-schedule";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { closeoutPostgresFixture } from "@/lib/metering/history-closeout/postgres.test-fixture";
import { notifySiteAuditCompletion } from "@/lib/site-audit/notify";
import { refreshProjectOverviewBatchActivity } from "@/lib/temporal/project-overview-refresh-activity";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { VERIFICATION_MAX_AGE_MS } from "./model";
import { checkStoredVerification } from "./service";

const runtime = vi.hoisted(() => ({
  database: vi.fn<() => PrismaClient>(),
  audit: vi.fn(async (_input: { projectId: string }) => undefined),
  snapshot: vi.fn(async (_input: { projectId: string }) => ({ status: "saved" })),
}));
vi.mock("server-only", () => ({}));
vi.mock("node:timers/promises", () => ({ setTimeout: async () => undefined }));
vi.mock("@/lib/db/prisma", () => ({
  // Every read and write goes to the migrated database, so a field it does not have fails here.
  prisma: new Proxy(
    {},
    {
      get(_target, key) {
        const database = runtime.database();
        const value = Reflect.get(database, key, database);
        return typeof value === "function" ? value.bind(database) : value;
      },
    },
  ),
}));
vi.mock("@/lib/deployment/deployment", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/deployment/deployment")>()),
  deploymentMode: () => "cloud",
}));
vi.mock("@/lib/operations/access-extension", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/operations/access-extension")>()),
  resolveOwnersPaidCoverage: async () => new Set<string>(),
}));
vi.mock("@/lib/operations/verified-domain-snapshot-extension", () => ({
  ensureVerifiedDomainOverviewSnapshot: runtime.snapshot,
}));
vi.mock("@/lib/activity/account-milestone-extension", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity/account-milestone-extension")>()),
  recordDomainVerifiedMilestone: vi.fn(),
}));
vi.mock("@/lib/actions/_shared", () => ({
  getActionActor: async () => ({ id: "closeout-owner" }),
  requireProjectScope: async () => ({ id: "normal" }),
}));
vi.mock("@/lib/site-audit/worker-config", () => ({ siteAuditWorkerAvailable: async () => true }));
vi.mock("@/lib/site-audit/runs", () => ({ createSiteAuditRun: runtime.audit }));

const projectId = "normal";
let fixture: Awaited<ReturnType<typeof closeoutPostgresFixture>>;
beforeAll(async () => {
  fixture = await closeoutPostgresFixture();
  runtime.database.mockReturnValue(fixture.db);
  await fixture.db.instanceSetting.create({
    data: { key: "domainVerification.enabled", value: "1" },
  });
}, 120_000);
afterAll(async () => {
  await fixture?.close();
});
beforeEach(async () => {
  await fixture.db.projectDomainVerification.deleteMany({ where: { projectId } });
  await fixture.db.projectOverviewSchedule.deleteMany({ where: { projectId } });
});

function challenge(data: { verifiedAt?: Date; proofScope?: string; failures?: number } = {}) {
  return fixture.db.projectDomainVerification.create({
    data: { projectId, domain: "example.com", method: "dns_txt", token: "fixture-token", ...data },
  });
}
const proof = (result: "verified" | "missing") => ({
  dns: async () => result,
  search: async () => ({ result: "missing" as const, scope: null }),
});
async function refreshedProjects() {
  runtime.snapshot.mockClear();
  runtime.audit.mockClear();
  await refreshProjectOverviewBatchActivity(null);
  return runtime.snapshot.mock.calls.map(([input]) => input.projectId);
}

it("grants a new verification and the hourly refresh then picks the project up", async () => {
  const row = await challenge();
  expect(await refreshedProjects()).toEqual([]);

  const granted = await checkStoredVerification(row, new Date(), proof("verified"));

  expect(granted.verifiedAt).not.toBeNull();
  expect(
    await fixture.db.projectOverviewSchedule.findUniqueOrThrow({ where: { projectId } }),
  ).toMatchObject({ siteAuditCadence: "weekly" });
  expect(await refreshedProjects()).toEqual([projectId]);
  expect(runtime.audit).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ projectId, domain: "example.com" }),
  );
  expect(
    await fixture.db.projectOverviewSchedule.findUniqueOrThrow({ where: { projectId } }),
  ).toMatchObject({ lastStatus: "ok", lastErrorCode: null });
});

it("revokes after the third failed check and the hourly refresh stops", async () => {
  const row = await challenge({ verifiedAt: new Date(), proofScope: "domain", failures: 2 });
  expect(await refreshedProjects()).toEqual([projectId]);

  const revoked = await checkStoredVerification(row, new Date(), proof("missing"));

  expect(revoked).toMatchObject({ verifiedAt: null, failures: 3 });
  expect(revoked.revokedAt).not.toBeNull();
  expect(await refreshedProjects()).toEqual([]);
});

it("skips a verification that was not renewed in time", async () => {
  await challenge({
    verifiedAt: new Date(Date.now() - VERIFICATION_MAX_AGE_MS - 60_000),
    proofScope: "domain",
  });
  expect(await refreshedProjects()).toEqual([]);
});

it("reads the project fields of the schedule settings and the audit email", async () => {
  await challenge({ verifiedAt: new Date(), proofScope: "domain" });
  await expect(
    readProjectOverviewScheduleAction({ projectId: "prj_public_1" }),
  ).resolves.toMatchObject({ isVerified: true });
  await expect(notifySiteAuditCompletion("run_missing")).resolves.toBeUndefined();
});
