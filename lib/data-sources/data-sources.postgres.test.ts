import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/worker-intents/realtime", () => ({ publishWorkerIntent: vi.fn(async () => ({})) }));
const gate = vi.hoisted(() => ({ blocked: new Set<string>(), openSearch: new Set<string>() }));
vi.mock("@/lib/operations/access-extension", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/operations/access-extension")>()),
  assertRequestAccess: vi.fn(async () => undefined),
  resolveOwnersPaidCoverage: vi.fn(async (ids: string[]) => new Set(ids)),
  resolveFreeSearchConsoleProjects: vi.fn(async () => gate.openSearch),
  resolveOwnersWithoutRequestAccess: vi.fn(async () => gate.blocked),
}));

import type { PersonalApiContext } from "@/lib/api/context";
import { listProjectSummaries } from "@/lib/api/project-summaries";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id-resources";
import { encryptSecret } from "@/lib/providers/crypto";
import { markImportFailed } from "@/lib/search-insights/sync/import-state";
import { claimFirstTrafficSyncIntent } from "@/lib/traffic/first-sync-intent-claim";
import { publishWorkerIntent } from "@/lib/worker-intents/realtime";
import { loadDataSources } from "./load";
import { refreshDataSources } from "./refresh";

const now = new Date();
const users: string[] = [];
let ownerId: string;

async function user(name: string) {
  const row = await prisma.user.create({
    data: { email: `${name}-${randomUUID()}@example.com`, name, publicId: makePublicId("usr") },
  });
  users.push(row.id);
  return row.id;
}

async function project(member: string, role: "owner" | "viewer" = "owner", owner = member) {
  return prisma.project.create({
    data: {
      domain: "example.com",
      members: { create: { publicId: makePublicId("mbr"), role, userId: member } },
      name: "Example",
      ownerId: owner,
      publicId: makePublicId("prj"),
    },
  });
}

async function connect(projectId: string, provider: "ga4" | "gsc", login?: string) {
  return prisma.providerConnection.create({
    data: {
      credentialsEncrypted: login
        ? encryptSecret(JSON.stringify({ apiKey: "refresh-token", login }))
        : null,
      kind: "analytics",
      projectId,
      provider,
      publicId: makePublicId("conn"),
      status: "connected",
    },
  });
}

function trafficRun(projectId: string, connectionId: string, status: string, at = now) {
  return prisma.operationalRun.create({
    data: {
      connectionId,
      errorClass: status === "failed" ? "provider_error" : null,
      finishedAt: at,
      kind: "traffic_sync",
      projectId,
      provider: "ga4",
      startedAt: at,
      status,
    },
  });
}

async function summaries(userId: string, search = "") {
  const url = new URL(`https://example.com/api/v1/me/project-summaries${search}`);
  const ctx = { auth: { user: { id: userId } }, headers: new Headers(), url };
  const response = await listProjectSummaries(ctx as unknown as PersonalApiContext);
  return response.json();
}

const source = async (projectId: string, id: string) =>
  (await loadDataSources([projectId], now)).get(projectId)?.find((item) => item.id === id);

const refresh = (projectId: string, sources: ("analytics" | "search_console")[]) =>
  refreshDataSources({ actorId: null, now, projectId, sources });

beforeAll(async () => {
  ownerId = await user("owner");
});
beforeEach(() => {
  gate.blocked.clear();
  gate.openSearch.clear();
  vi.mocked(publishWorkerIntent).mockClear();
});
afterAll(async () => {
  await prisma.project.deleteMany({ where: { ownerId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});

describe("project summaries on PostgreSQL", () => {
  it("runs the same statements for 50 projects as for one", async () => {
    const few = await user("few");
    const many = await user("many");
    await project(few);
    for (let index = 0; index < 51; index += 1) await project(many);
    const statements = async (userId: string) => {
      const query = vi.spyOn(
        (await import("pg")).default.Client.prototype as unknown as { query: () => unknown },
        "query",
      );
      const body = await summaries(userId);
      const count = query.mock.calls.length;
      query.mockRestore();
      return { body, count };
    };
    await statements(few);
    const one = await statements(few);
    const page = await statements(many);
    expect(one.body.data).toHaveLength(1);
    expect(page.body.data).toHaveLength(50);
    expect(one.count).toBeGreaterThan(5);
    expect(page.count).toBe(one.count);

    const rest = await summaries(many, `?cursor=${page.body.meta.next_cursor}`);
    expect(rest.data).toHaveLength(1);
    expect(rest.meta.next_cursor).toBeNull();
    expect(page.body.data.map((item: { id: string }) => item.id)).not.toContain(rest.data[0].id);
  });

  it("returns only the caller's projects, with the caller's role and unread alerts", async () => {
    const reader = await user("reader");
    const shared = await project(reader, "viewer", ownerId);
    await project(ownerId);
    const alert = (userId: string, extra = {}) =>
      prisma.notification.create({
        data: {
          projectId: shared.id,
          publicId: makePublicId("ntf"),
          title: "Alert",
          type: "alert_fired",
          userId,
          ...extra,
        },
      });
    await alert(reader);
    await alert(reader, { readAt: now });
    await alert(reader, { withdrawnAt: now });
    await alert(reader, { type: "check_complete" });
    await alert(ownerId);
    const body = await summaries(reader);
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      id: shared.publicId,
      role: "viewer",
      unread_alert_count: 1,
    });

    await prisma.membership.deleteMany({ where: { projectId: shared.id, userId: reader } });
    expect((await summaries(reader)).data).toEqual([]);
  });
});

describe("source freshness on PostgreSQL", () => {
  it("separates a missing, expired, blocked, failed and working source", async () => {
    const { id } = await project(ownerId);
    expect(await source(id, "analytics")).toMatchObject({ state: "not_connected" });
    const connection = await connect(id, "ga4");
    expect(await source(id, "analytics")).toMatchObject({ lastSuccessAt: null, state: "never" });
    const yesterday = new Date(now.getTime() - 86_400_000);
    await trafficRun(id, connection.id, "succeeded_with_data", yesterday);
    expect(await source(id, "analytics")).toMatchObject({ lastSuccessAt: yesterday, state: "ok" });
    await trafficRun(id, connection.id, "failed");
    expect(await source(id, "analytics")).toMatchObject({
      lastSuccessAt: yesterday,
      reason: "provider_error",
      state: "failed",
    });
    gate.blocked.add(ownerId);
    expect(await source(id, "analytics")).toMatchObject({ state: "blocked_by_plan" });
    await prisma.providerConnection.update({
      data: { status: "needs_reauth" },
      where: { id: connection.id },
    });
    expect(await source(id, "analytics")).toMatchObject({ state: "needs_reauth" });
  });

  it("ignores the import of a property the project no longer uses", async () => {
    const { id } = await project(ownerId);
    await connect(id, "gsc", "sc-domain:example.com");
    const imported = (property: string) =>
      prisma.searchAnalyticsImport.create({
        data: {
          lastSyncFinishedAt: now,
          projectId: id,
          property,
          source: "gsc",
          state: "completed",
        },
      });
    await imported("sc-domain:old.example.com");
    expect(await source(id, "search_console")).toMatchObject({ state: "never" });
    await imported("sc-domain:example.com");
    expect(await source(id, "search_console")).toMatchObject({ lastSuccessAt: now, state: "ok" });
  });

  it("follows an audit from its first run to its result", async () => {
    const { id } = await project(ownerId);
    expect(await source(id, "site_audit")).toMatchObject({ state: "never" });
    const report = await prisma.agentReport.create({
      data: {
        body: {},
        kind: "site_audit",
        projectId: id,
        provenance: {},
        publicId: makePublicId("agr"),
        title: "Audit",
      },
    });
    const run = await prisma.siteAuditRun.create({
      data: {
        budgetPages: 10,
        projectId: id,
        publicId: makePublicId("agr"),
        reportId: report.id,
        requestedPages: 10,
        state: "running",
        target: "https://example.com/",
      },
    });
    // A running audit already owns a report row; that row is not a result.
    expect(await source(id, "site_audit")).toMatchObject({ refreshing: true, state: "never" });
    await prisma.siteAuditRun.update({
      data: { completedAt: now, pagesCrawled: 10, state: "complete" },
      where: { id: run.id },
    });
    expect(await source(id, "site_audit")).toMatchObject({
      lastSuccessAt: now,
      refreshing: false,
      state: "ok",
    });
  });

  it("clears a failed audit once a later small audit succeeds", async () => {
    const { id } = await project(ownerId);
    const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
    const report = (createdAt: Date) =>
      prisma.agentReport.create({
        data: {
          body: {},
          createdAt,
          kind: "site_audit",
          projectId: id,
          provenance: {},
          publicId: makePublicId("agr"),
          title: "Audit",
        },
      });
    await prisma.siteAuditRun.create({
      data: {
        budgetPages: 10,
        createdAt: at(-20),
        projectId: id,
        publicId: makePublicId("agr"),
        reportId: (await report(at(-20))).id,
        requestedPages: 10,
        state: "failed",
        stopReason: "error",
        target: "https://example.com/",
      },
    });
    expect(await source(id, "site_audit")).toMatchObject({ reason: "error", state: "failed" });
    // An audit that finishes inside the request stores a report and no run row.
    await report(at(-10));
    expect(await source(id, "site_audit")).toMatchObject({
      lastSuccessAt: at(-10),
      reason: null,
      state: "ok",
    });
  });
});

describe("free refresh on PostgreSQL", () => {
  it("turns parallel requests into one worker intent", async () => {
    const { id } = await project(ownerId);
    const connection = await connect(id, "ga4");
    const results = await Promise.all(Array.from({ length: 5 }, () => refresh(id, ["analytics"])));
    expect(results.flat().map(({ status }) => status)).toEqual(Array(5).fill("queued"));
    expect(publishWorkerIntent).toHaveBeenCalledOnce();
    const audits = await prisma.auditLog.findMany({
      select: { after: true },
      where: { action: "traffic.sync_now", projectId: id },
    });
    expect(audits).toEqual([{ after: { providers: ["ga4"] } }]);
    expect(await source(id, "analytics")).toMatchObject({ refreshing: true });
    expect(await claimFirstTrafficSyncIntent({ connectionId: connection.id })).toMatchObject({
      projectId: id,
    });
  });

  it("does not repeat a sync that succeeded today, but retries one that failed", async () => {
    const { id } = await project(ownerId);
    const connection = await connect(id, "ga4");
    await trafficRun(id, connection.id, "failed");
    expect(await refresh(id, ["analytics"])).toMatchObject([{ status: "queued" }]);
    expect(await claimFirstTrafficSyncIntent({ connectionId: connection.id })).not.toBeNull();
    await trafficRun(id, connection.id, "succeeded_empty");
    await prisma.providerConnection.update({
      data: { firstSyncFinishedAt: now },
      where: { id: connection.id },
    });
    expect(await refresh(id, ["analytics"])).toMatchObject([{ status: "fresh" }]);
  });

  it("keeps Search Console open on Free while analytics needs a plan", async () => {
    const { id } = await project(ownerId);
    await connect(id, "gsc", "sc-domain:example.com");
    await connect(id, "ga4");
    gate.blocked.add(ownerId);
    expect(await source(id, "search_console")).toMatchObject({ state: "blocked_by_plan" });
    gate.openSearch.add(id);
    expect(await source(id, "search_console")).toMatchObject({ state: "never" });
    expect(await source(id, "ai_visibility")).toMatchObject({ state: "never" });
    expect(await source(id, "page_indexing")).toMatchObject({ state: "blocked_by_plan" });
    expect(await refresh(id, ["search_console", "analytics"])).toMatchObject([
      { status: "queued" },
      { reason: "activation_required", status: "skipped" },
    ]);
  });

  it("retries a sync the provider put off with a rate limit", async () => {
    const { id } = await project(ownerId);
    const connection = await connect(id, "ga4");
    await trafficRun(id, connection.id, "deferred_rate_limit");
    expect(await refresh(id, ["analytics"])).toMatchObject([{ status: "queued" }]);
    // "Queued" is a promise: the worker has to find this request.
    expect(await claimFirstTrafficSyncIntent({ connectionId: connection.id })).not.toBeNull();
  });

  it("asks for a pause after a failed attempt and reports when it ends", async () => {
    const { id } = await project(ownerId);
    const connection = await connect(id, "ga4");
    await prisma.providerConnection.update({
      data: { firstSyncFinishedAt: now, firstSyncRequestedAt: now },
      where: { id: connection.id },
    });
    await trafficRun(id, connection.id, "failed");
    const [result] = await refresh(id, ["analytics"]);
    expect(result).toMatchObject({ reason: "cooldown", status: "skipped" });
    expect(new Date(result?.nextAllowedAt ?? 0).getTime()).toBeGreaterThan(now.getTime());
  });

  it("explains every blocked source and writes nothing for it", async () => {
    const { id } = await project(ownerId);
    expect(await refresh(id, ["search_console", "analytics"])).toMatchObject([
      { id: "search_console", reason: "not_connected", status: "skipped" },
      { id: "analytics", reason: "not_connected", status: "skipped" },
    ]);
    await connect(id, "ga4");
    gate.blocked.add(ownerId);
    expect(await refresh(id, ["analytics"])).toMatchObject([
      { reason: "activation_required", status: "skipped" },
    ]);
    expect(publishWorkerIntent).not.toHaveBeenCalled();
  });

  it.each([
    { pausedReason: null, state: "failed" },
    { pausedReason: "user", state: "never" },
  ])("reports an import the worker gave up on ($pausedReason pause)", async (expected) => {
    const { id } = await project(ownerId);
    await connect(id, "gsc", "sc-domain:example.com");
    await prisma.searchAnalyticsImport.create({
      data: {
        pausedReason: expected.pausedReason,
        projectId: id,
        property: "sc-domain:example.com",
        source: "gsc",
        state: "running",
        workflowId: "backfill",
      },
    });
    await markImportFailed(id, "sc-domain:example.com");
    expect(await source(id, "search_console")).toMatchObject({
      refreshing: false,
      state: expected.state,
    });
  });

  it("restarts a Search Console import that stopped on an error", async () => {
    const { id } = await project(ownerId);
    await connect(id, "gsc", "sc-domain:example.com");
    await prisma.searchAnalyticsImport.create({
      data: {
        pausedReason: "error",
        projectId: id,
        property: "sc-domain:example.com",
        source: "gsc",
        state: "paused",
      },
    });
    expect(await source(id, "search_console")).toMatchObject({ state: "failed" });
    expect(await refresh(id, ["search_console"])).toMatchObject([{ status: "queued" }]);
    expect(await source(id, "search_console")).toMatchObject({ refreshing: true, state: "never" });
  });

  it("queues Search Console through its own importer", async () => {
    const { id } = await project(ownerId);
    await connect(id, "gsc", "sc-domain:example.com");
    expect(await refresh(id, ["search_console"])).toMatchObject([
      { reason: null, status: "queued" },
    ]);
    expect(await source(id, "search_console")).toMatchObject({ refreshing: true });
    expect(await refresh(id, ["search_console"])).toMatchObject([
      { reason: null, status: "queued" },
    ]);
  });
});
