import { getAgentReport, listAgentReportPage, listAgentReports } from "@/lib/agent-reports/service";
import { makePublicId } from "@/lib/db/public-id-resources";
import { closeoutPostgresFixture } from "@/lib/metering/history-closeout/postgres.test-fixture";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inspectHtml } from "./html";
import { readSiteAuditIssueOverview, readSiteAuditIssuePages } from "./issue-evidence";
import { auditPageEvidence } from "./page-evidence";
import { createCrawlStore, urlHash } from "./pages-store";
import { purgeExpiredSiteAudits } from "./retention-purge";
import type { SiteAuditPage } from "./schema";

const fixtureState = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    return fixtureState.db;
  },
}));

import { failSiteAuditActivity } from "@/lib/temporal/site-audit-activities";
import {
  cancelSiteAuditRun,
  createSiteAuditRun,
  listSiteAuditRunPageSlice,
  readSiteAuditRun,
  resumeSiteAuditRun,
} from "./runs";
import { listSiteAudits, readSiteAudit } from "./service";

const page: SiteAuditPage = {
  url: "https://example.com/",
  finalUrl: "https://example.com/",
  status: 200,
  responseTimeMs: 1,
  title: "Example",
  description: null,
  canonical: null,
  headings: [],
  h1Count: 0,
  indexable: true,
  robots: null,
  internalLinkCount: 1,
  externalLinkCount: 0,
  internalLinks: ["https://example.com/next"],
  imageCount: 0,
  missingAltCount: 0,
  issues: [],
};

describe("site audit persisted page fencing", () => {
  let fixture: Awaited<ReturnType<typeof closeoutPostgresFixture>>;
  beforeAll(async () => {
    fixture = await closeoutPostgresFixture();
    fixtureState.db = fixture.db;
  }, 180_000);
  afterAll(async () => {
    await fixture?.close();
  });
  async function createRun(pageLimit = 15) {
    const report = await fixture.db.agentReport.create({
      data: {
        projectId: "normal",
        publicId: makePublicId("agr"),
        kind: "site_audit",
        title: "Audit",
        body: {},
        provenance: {},
      },
    });
    const run = await fixture.db.siteAuditRun.create({
      data: {
        publicId: report.publicId,
        projectId: "normal",
        reportId: report.id,
        target: page.url,
        requestedPages: pageLimit,
        budgetPages: pageLimit,
        frontier: { create: { url: page.url, urlHash: urlHash(page.url), depth: 0 } },
      },
    });
    return { run, store: createCrawlStore(fixture.db) };
  }
  it("caps unique frontier entries at twice the page allowance, including redirect aliases", async () => {
    const { run, store } = await createRun(2);
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("Expected a claimed audit.");
    const alias = "https://www.example.com/";
    const first = "https://www.example.com/first";
    const second = "https://www.example.com/second";
    const omitted = "https://www.example.com/omitted";
    expect(
      await store.save({
        claim,
        entry: { url: page.url, depth: 0 },
        page: { ...page, finalUrl: alias },
        discovered: [page.url, alias, first, first, second, omitted],
        requests: 2,
      }),
    ).toBe(true);
    const frontier = await fixture.db.siteAuditFrontier.findMany({
      where: { runId: run.id },
      select: { url: true, state: true },
    });
    expect(frontier).toHaveLength(4);
    expect(frontier).toEqual(
      expect.arrayContaining([
        { url: page.url, state: "done" },
        { url: alias, state: "done" },
        { url: first, state: "queued" },
        { url: second, state: "queued" },
      ]),
    );
    await store.finish(claim, "page_budget", 0);
    const saved = await readSiteAudit("normal", run.publicId);
    expect(saved?.result.limitations).toContain(
      "The URL discovery limit was reached. This audit may not include every reachable page.",
    );
    expect(await readSiteAuditRun("normal", run.publicId)).toMatchObject({
      discoveryLimited: true,
    });
  });

  it("expires post-policy frontier, evidence, and summaries while preserving older reports", async () => {
    const { db } = fixture;
    const legacy = (await createRun()).run;
    await db.instanceSetting.upsert({
      where: { key: "siteAudit.worker" },
      update: { value: "1" },
      create: { key: "siteAudit.worker", value: "1" },
    });
    await db.instanceSetting.upsert({
      where: { key: "siteAudit.retentionStartsAt" },
      create: { key: "siteAudit.retentionStartsAt", value: "2026-01-01T00:00:00Z" },
      update: { value: "2026-01-01T00:00:00Z" },
    });
    const saved = await createSiteAuditRun({
      projectId: "normal",
      actorId: null,
      domain: "example.com",
      target: page.url,
      requestedPages: 2,
    });
    const run = await db.siteAuditRun.findUniqueOrThrow({ where: { publicId: saved.id } });
    const store = createCrawlStore(db);
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("Expected a claimed audit.");
    await store.save({
      claim,
      entry: { url: page.url, depth: 0 },
      discovered: ["https://example.com/next"],
      requests: 2,
      page: {
        ...page,
        issues: [
          { code: "missing_description", severity: "warning", message: "Missing description." },
        ],
      },
    });
    await store.finish(claim, "page_budget", 0);
    const retention = await db.siteAuditRetention.findUniqueOrThrow({
      where: { reportId: run.reportId },
    });
    if (!retention.detailsUntil || !retention.frontierUntil)
      throw new Error("Expected expiry dates.");
    expect(retention.detailsUntil.getTime() - retention.frontierUntil.getTime()).toBe(
      23 * 86_400_000,
    );
    const expired = new Date(Date.now() - 1000);
    await db.siteAuditRetention.update({
      where: { reportId: run.reportId },
      data: { frontierUntil: expired },
    });
    await expect(resumeSiteAuditRun("normal", saved.id, { actorId: null })).rejects.toThrow(
      "resume window expired",
    );
    await purgeExpiredSiteAudits(db);
    expect(await db.siteAuditFrontier.count({ where: { runId: run.id } })).toBe(0);
    expect(await db.siteAuditPage.count({ where: { runId: run.id } })).toBe(1);
    await db.siteAuditRetention.update({
      where: { reportId: run.reportId },
      data: { detailsUntil: expired },
    });
    expect(await listSiteAuditRunPageSlice("normal", saved.id, 0)).toEqual({
      pages: [],
      next: null,
    });
    expect(await readSiteAudit("normal", saved.id)).toMatchObject({
      result: { pages: [], detailsExpiredAt: expired.toISOString(), summary: { pages: 1 } },
      run: { resumeExpired: true },
    });
    await purgeExpiredSiteAudits(db);
    expect(await db.siteAuditPage.count({ where: { runId: run.id } })).toBe(0);
    const stored = await db.agentReport.findUniqueOrThrow({ where: { id: run.reportId } });
    expect(stored.body).toMatchObject({ pages: [], detailsExpiredAt: expired.toISOString() });
    expect((await readSiteAuditIssueOverview("normal", saved.id))?.groups).toContainEqual(
      expect.objectContaining({ rule: "missing_description", count: 1 }),
    );
    await db.siteAuditRetention.update({
      where: { reportId: run.reportId },
      data: { summaryUntil: expired },
    });
    expect(await readSiteAuditRun("normal", saved.id)).toBeNull();
    expect(await listSiteAuditRunPageSlice("normal", saved.id, 0)).toBeNull();
    expect(await listAgentReports({ projectId: "normal" })).not.toContainEqual(
      expect.objectContaining({ id: saved.id }),
    );
    expect((await listAgentReportPage({ projectId: "normal" })).reports).not.toContainEqual(
      expect.objectContaining({ id: saved.id }),
    );
    await purgeExpiredSiteAudits(db);
    await purgeExpiredSiteAudits(db);
    expect(await db.agentReport.findUnique({ where: { id: run.reportId } })).toBeNull();
    expect(await db.agentReport.findUnique({ where: { id: legacy.reportId } })).toBeTruthy();
    await db.instanceSetting.delete({ where: { key: "siteAudit.retentionStartsAt" } });
  });

  it("expires a legacy paused run before its retention schedule is repaired", async () => {
    const { db } = fixture;
    const { run } = await createRun();
    const pausedAt = new Date(Date.now() - 8 * 86_400_000);
    await db.siteAuditRun.update({
      where: { id: run.id },
      data: { state: "paused", updatedAt: pausedAt, lastHeartbeatAt: pausedAt },
    });
    await db.siteAuditRetention.create({ data: { reportId: run.reportId } });
    await expect(resumeSiteAuditRun("normal", run.publicId, { actorId: null })).rejects.toThrow(
      "resume window expired",
    );
    await expect(
      cancelSiteAuditRun("normal", run.publicId, { actorId: null }),
    ).resolves.toMatchObject({
      state: "paused",
      resumeExpired: true,
    });
    expect(await readSiteAuditRun("normal", run.publicId)).toMatchObject({ resumeExpired: true });
  });

  it("sets expiry at the database when an older worker stops an enrolled audit", async () => {
    const { db } = fixture;
    const { run } = await createRun();
    await db.siteAuditRetention.create({ data: { reportId: run.reportId } });
    await db.siteAuditPage.create({
      data: {
        runId: run.id,
        ordinal: 1,
        urlHash: urlHash(page.url),
        facts: {
          ...page,
          issues: [
            { code: "missing_description", severity: "warning", message: "Missing description." },
          ],
        },
      },
    });
    const stoppedAt = new Date(Date.now() - 31 * 86_400_000);
    await db.siteAuditRun.update({
      where: { id: run.id },
      data: {
        state: "stopped",
        stopReason: "page_budget",
        completedAt: stoppedAt,
        pagesCrawled: 1,
      },
    });
    expect(await listSiteAuditRunPageSlice("normal", run.publicId, 0)).toEqual({
      pages: [],
      next: null,
    });
    expect(await readSiteAuditRun("normal", run.publicId)).toMatchObject({ resumeExpired: true });

    const { run: expired } = await createRun();
    await db.siteAuditRetention.create({ data: { reportId: expired.reportId } });
    await db.siteAuditRun.update({
      where: { id: expired.id },
      data: { state: "complete", completedAt: new Date(Date.now() - 370 * 86_400_000) },
    });
    expect(await readSiteAuditRun("normal", expired.publicId)).toBeNull();
    expect(await getAgentReport({ projectId: "normal", reportId: expired.publicId })).toBeNull();
    expect((await listAgentReportPage({ projectId: "normal" })).reports).not.toContainEqual(
      expect.objectContaining({ id: expired.publicId }),
    );
    await purgeExpiredSiteAudits(db);
    expect(await db.siteAuditPage.count({ where: { runId: run.id } })).toBe(0);
    expect(await readSiteAuditIssueOverview("normal", run.publicId)).toMatchObject({
      groups: [{ rule: "missing_description", count: 1 }],
    });
  });

  it("leaves legacy issue totals unavailable when a previous purge deleted some pages", async () => {
    const { db } = fixture;
    const { run } = await createRun();
    await db.siteAuditRetention.create({ data: { reportId: run.reportId } });
    await db.siteAuditPage.create({
      data: { runId: run.id, ordinal: 2, urlHash: urlHash(page.url), facts: page },
    });
    await db.siteAuditRun.update({
      where: { id: run.id },
      data: {
        state: "complete",
        completedAt: new Date(Date.now() - 31 * 86_400_000),
        pagesCrawled: 2,
      },
    });
    await purgeExpiredSiteAudits(db);
    expect(await readSiteAuditIssueOverview("normal", run.publicId)).toBeNull();
  });

  it("redacts HTTP evidence when an older worker marks a recheck as purged", async () => {
    const { db } = fixture;
    const expiredAt = new Date(Date.now() - 1000);
    const report = await db.agentReport.create({
      data: {
        projectId: "normal",
        publicId: makePublicId("agr"),
        kind: "site_audit_recheck",
        title: "Site audit recheck",
        body: { state: "fixed", observedStatus: 200, targets: [] },
        provenance: {},
        siteAuditRetention: { create: { detailsUntil: expiredAt } },
      },
    });
    await db.siteAuditRetention.update({
      where: { reportId: report.id },
      data: { detailsUntil: null, detailsPurgedAt: expiredAt },
    });
    const stored = await db.agentReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(stored.body).toEqual({ state: "fixed", targets: [] });
  });

  it("removes recheck HTTP evidence from the report projection and then from storage", async () => {
    const { db } = fixture;
    const report = await db.agentReport.create({
      data: {
        projectId: "normal",
        publicId: makePublicId("agr"),
        kind: "site_audit_recheck",
        title: "Site audit recheck",
        body: { state: "fixed", observedStatus: 200, targets: [{ url: page.url }] },
        provenance: { recheck: { pageUrl: page.url } },
        siteAuditRetention: { create: { detailsUntil: new Date(Date.now() - 1000) } },
      },
    });
    const projected = await getAgentReport({ projectId: "normal", reportId: report.publicId });
    expect(projected?.body).toEqual({ state: "fixed", targets: [] });
    expect(projected?.provenance).toEqual({});
    await purgeExpiredSiteAudits(db);
    const stored = await db.agentReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(stored.body).toEqual(projected?.body);
    expect(stored.provenance).toEqual({});
  });
  it("recounts the frontier after an older worker writes a page during rollout", async () => {
    const { run, store } = await createRun(3);
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("Expected a claimed audit.");
    const next = "https://example.com/next";
    await store.save({
      claim,
      entry: { url: page.url, depth: 0 },
      page,
      discovered: [next],
      requests: 1,
    });
    await fixture.db.$transaction(async (tx) => {
      await tx.siteAuditFrontier.createMany({
        data: ["old-a", "old-b"].map((slug) => {
          const url = `https://example.com/${slug}`;
          return { runId: run.id, url, urlHash: urlHash(url), depth: 1 };
        }),
      });
      await tx.siteAuditRun.update({
        where: { id: run.id },
        data: { pagesCrawled: { increment: 1 } },
      });
    });
    expect(
      await store.save({
        claim,
        entry: { url: next, depth: 1 },
        page: { ...page, url: next, finalUrl: next },
        discovered: Array.from({ length: 3 }, (_, i) => `https://example.com/new-${i}`),
        requests: 1,
      }),
    ).toBe(true);
    expect(await fixture.db.siteAuditFrontier.count({ where: { runId: run.id } })).toBe(6);
    expect(
      await fixture.db.siteAuditRun.findUniqueOrThrow({ where: { id: run.id } }),
    ).toMatchObject({ frontierEntries: 6, frontierCountedThrough: 3, discoveryLimited: true });
  });

  it("preserves the discovery stop when HTML parsing omitted reachable URLs", async () => {
    const { run, store } = await createRun(1000);
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("Expected a claimed audit.");
    const inspected = inspectHtml(
      {
        html: Array.from({ length: 201 }, (_, index) => `<a href="/p${index}">Link</a>`).join(""),
        url: page.url,
        status: 200,
        headers: new Headers({ "content-type": "text/html" }),
        responseTimeMs: 1,
      },
      page.url,
    );
    expect(inspected.discovered).toHaveLength(200);
    expect(inspected.discoveryTruncated).toBe(true);
    await expect(
      store.save({ claim, entry: { url: page.url, depth: 0 }, requests: 1, ...inspected }),
    ).resolves.toBe(true);
    await expect(store.finish(claim, "finished", 0)).resolves.toMatchObject({
      state: "stopped",
      stopReason: "discovery_limit",
    });
    await cancelSiteAuditRun("normal", run.publicId, { actorId: null });
    expect(await readSiteAuditRun("normal", run.publicId)).toMatchObject({
      state: "stopped",
      stopReason: "discovery_limit",
    });
  });
  it("commits the page and frontier once even if the activity replays", async () => {
    const { run, store } = await createRun();
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    const entry = { url: page.url, depth: 0 };
    expect(
      await store.save({
        claim,
        entry,
        page,
        discovered: ["https://example.com/next"],
        requests: 1,
      }),
    ).toBe(true);
    expect(
      await store.save({
        claim,
        entry,
        page,
        discovered: ["https://example.com/next"],
        requests: 1,
      }),
    ).toBe(false);
    expect(
      await fixture.db.siteAuditRun.findUniqueOrThrow({ where: { id: run.id } }),
    ).toMatchObject({ pagesCrawled: 1, requests: 1 });
    expect(await fixture.db.siteAuditPage.count({ where: { runId: run.id } })).toBe(1);
    expect(await store.next(claim)).toMatchObject({ url: "https://example.com/next" });
    const next = {
      ...page,
      url: "https://example.com/next",
      finalUrl: "https://example.com/next",
      indexable: false,
      issues: [
        { code: "missing_title", severity: "warning" as const, message: "Title is missing." },
      ],
    };
    expect(
      await store.save({
        claim,
        entry: { url: next.url, depth: 1 },
        page: next,
        discovered: [],
        requests: 1,
      }),
    ).toBe(true);
    const evidence = await auditPageEvidence(fixture.db, run.id);
    expect(evidence.pages.map((item) => item.url)).toEqual([page.url, next.url]);
    expect(evidence.totals).toMatchObject({
      pages: 2,
      warnings: 1,
      errors: 0,
      indexable: 1,
      unavailable: 0,
    });
  });
  it.each(["cancelled", "stale lease"])("rejects writes for %s", async (condition) => {
    const { run, store } = await createRun();
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    await fixture.db.siteAuditRun.update({
      where: { id: run.id },
      data: condition === "cancelled" ? { state: "cancelled" } : { leaseToken: "new-owner" },
    });
    expect(
      await store.save({
        claim,
        entry: { url: page.url, depth: 0 },
        page,
        discovered: [],
        requests: 1,
      }),
    ).toBe(false);
    expect(await fixture.db.siteAuditPage.count({ where: { runId: run.id } })).toBe(0);
  });
  it("reads the committed count after acquiring a lease", async () => {
    const { run, store } = await createRun();
    await fixture.db.siteAuditRun.update({ where: { id: run.id }, data: { pagesCrawled: 14 } });
    const spy = vi.spyOn(fixture.db.siteAuditRun, "findUniqueOrThrow").mockResolvedValueOnce(run);
    try {
      expect(await store.claim(run.id)).toMatchObject({ pagesCrawled: 14 });
    } finally {
      spy.mockRestore();
    }
  });
  it("never commits a page beyond the resolved budget", async () => {
    const { run, store } = await createRun();
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    await store.limit(claim, { maxPages: 0, priority: 0, stopReason: "page_budget" });
    expect(
      await store.save({
        claim,
        entry: { url: page.url, depth: 0 },
        page,
        discovered: [],
        requests: 1,
      }),
    ).toBe(false);
    expect(await fixture.db.siteAuditPage.count({ where: { runId: run.id } })).toBe(0);
    expect(await store.next(claim)).toMatchObject({ url: page.url });
  });
  it("marks canonical destinations visited and preserves broken-link warnings in the saved report", async () => {
    const { run, store } = await createRun();
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    const destination = "https://www.example.com/";
    const missing = "https://www.example.com/missing";
    const finalMissing = "https://www.example.com/unavailable";
    await store.save({
      claim,
      entry: { url: page.url, depth: 0 },
      page: { ...page, finalUrl: destination, internalLinks: [missing, finalMissing] },
      discovered: [destination, missing],
      requests: 1,
    });
    expect(await store.next(claim)).toMatchObject({ url: missing });
    await store.save({
      claim,
      entry: { url: missing, depth: 1 },
      page: { ...page, url: missing, finalUrl: finalMissing, status: 404, indexable: false },
      discovered: [],
      requests: 1,
    });
    await store.finish(claim, "finished", 0);
    const report = await fixture.db.agentReport.findUniqueOrThrow({ where: { id: run.reportId } });
    expect(report.body).toMatchObject({
      summary: { pages: 2, warnings: 1 },
      pages: [
        expect.objectContaining({
          issues: [
            expect.objectContaining({
              code: "broken_internal_link",
              message: "2 sampled internal links returned HTTP errors.",
            }),
          ],
        }),
        expect.anything(),
      ],
    });
    expect(await listSiteAudits("normal")).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: run.publicId, kind: "site_audit" })]),
    );
    expect(await readSiteAudit("normal", run.publicId)).toMatchObject({
      id: run.publicId,
      result: { summary: { pages: 2, warnings: 1 } },
    });
    expect(await readSiteAudit("rollback", run.publicId)).toBeNull();
    expect(
      await readSiteAuditIssuePages({
        projectId: "normal",
        publicId: run.publicId,
        issue: "broken_internal_link",
        after: 0,
      }),
    ).toMatchObject({
      pages: [
        {
          page: { url: page.url },
          brokenLinks: [
            { url: missing, status: 404 },
            { url: finalMissing, status: 404 },
          ],
        },
      ],
    });
  });
  it("materializes distinct issue groups across the run and pages by ordinal", async () => {
    const { run, store } = await createRun();
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    const error = { code: "http_error", severity: "error", message: "HTTP 404" };
    await fixture.db.siteAuditPage.createMany({
      data: Array.from({ length: 17 }, (_, index) => {
        const url = `https://example.com/missing-${index}`;
        return {
          runId: run.id,
          ordinal: index + 1,
          urlHash: urlHash(url),
          facts: { ...page, url, finalUrl: url, status: 404, issues: [error, error] },
        };
      }),
    });
    await store.finish(claim, "finished", 0);
    expect(await readSiteAuditIssueOverview("normal", run.publicId)).toMatchObject({
      fetched: 17,
      unavailable: 0,
      blocked: 0,
      groups: [{ rule: "http_404", count: 17 }],
    });
    expect(await readSiteAuditIssueOverview("rollback", run.publicId)).toBeNull();
    const scope = { projectId: "normal", publicId: run.publicId, issue: "http_404" } as const;
    const first = await readSiteAuditIssuePages({ ...scope, after: 0 });
    expect(first?.pages).toHaveLength(15);
    expect(first?.next).toBe(15);
    const last = await readSiteAuditIssuePages({ ...scope, after: 15 });
    expect(last?.pages.map(({ page }) => page.url)).toEqual([
      "https://example.com/missing-15",
      "https://example.com/missing-16",
    ]);
    expect(last?.next).toBeNull();
    const { body } = await fixture.db.agentReport.findUniqueOrThrow({
      where: { id: run.reportId },
      select: { body: true },
    });
    const { completedAt } = body as { completedAt: string };
    expect(await readSiteAuditIssueOverview("normal", run.publicId, completedAt)).not.toBeNull();
    expect(
      await readSiteAuditIssuePages({ ...scope, expectedAt: "2000-01-01T00:00:00.000Z", after: 0 }),
    ).toBeNull();
    await fixture.db.siteAuditRun.update({
      where: { id: run.id },
      data: { state: "running", generation: { increment: 1 } },
    });
    expect(
      await readSiteAuditIssuePages({ ...scope, expectedAt: completedAt, after: 0 }),
    ).toBeNull();
  });
  it.each(["cancel", "fail"])("retains saved report pages after %s", async (operation) => {
    const { run, store } = await createRun();
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    await store.save({
      claim,
      entry: { url: page.url, depth: 0 },
      page,
      discovered: [],
      requests: 1,
    });
    if (operation === "cancel") await cancelSiteAuditRun("normal", run.publicId, { actorId: null });
    else await failSiteAuditActivity({ runId: run.id, generation: 0 });
    const report = await fixture.db.agentReport.findUniqueOrThrow({ where: { id: run.reportId } });
    expect(report.body).toMatchObject({
      state: "partial",
      summary: { pages: 1 },
      pages: [expect.objectContaining({ url: page.url })],
    });
  });
  it("does not let a previous workflow generation fail a resumed run", async () => {
    const { run } = await createRun();
    await fixture.db.siteAuditRun.update({
      where: { id: run.id },
      data: { generation: 1, state: "running", leaseToken: "new-worker" },
    });
    await failSiteAuditActivity({ runId: run.id, generation: 0 });
    expect(
      await fixture.db.siteAuditRun.findUniqueOrThrow({ where: { id: run.id } }),
    ).toMatchObject({
      generation: 1,
      state: "running",
      leaseToken: "new-worker",
      stopReason: null,
    });
  });
  it("releases only an owned lease and preserves crash-expiry recovery", async () => {
    const { run, store } = await createRun();
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    await store.release(claim);
    const replacement = await store.claim(run.id);
    if (!("token" in replacement)) throw new Error("run was not reclaimed");
    await store.release(claim);
    expect(
      await fixture.db.siteAuditRun.findUniqueOrThrow({ where: { id: run.id } }),
    ).toMatchObject({ leaseToken: replacement.token });
    await fixture.db.siteAuditRun.update({
      where: { id: run.id },
      data: { leaseExpiresAt: new Date(0) },
    });
    const recovered = await store.claim(run.id);
    expect(recovered).toHaveProperty("token");
    expect(recovered).not.toHaveProperty("token", replacement.token);
  });
  it("reads a long-domain worker report before and after completion", async () => {
    const domain = ["a".repeat(63), "b".repeat(63), "c".repeat(63), "d".repeat(57), "com"].join(
      ".",
    );
    const saved = await createSiteAuditRun({
      projectId: "normal",
      actorId: null,
      domain,
      target: `https://${domain}/`,
      requestedPages: 15,
    });
    expect(await readSiteAudit("normal", saved.id)).toMatchObject({
      result: { target: `https://${domain}/` },
      run: { state: "queued" },
    });
    const run = await fixture.db.siteAuditRun.findUniqueOrThrow({ where: { publicId: saved.id } });
    const store = createCrawlStore(fixture.db);
    const claim = await store.claim(run.id);
    if (!("token" in claim)) throw new Error("run was not claimed");
    await store.finish(claim, "finished", 0);
    expect(await readSiteAudit("normal", saved.id)).toMatchObject({
      result: { target: `https://${domain}/` },
      run: { state: "complete" },
    });
  });
  it("audits cancel and resume once each and rolls back when audit insertion fails", async () => {
    vi.stubEnv("SCHEDULER_DRIVER", "temporal");
    await fixture.db.instanceSetting.upsert({
      where: { key: "siteAudit.worker" },
      create: { key: "siteAudit.worker", value: "1" },
      update: { value: "1" },
    });
    const { run } = await createRun();
    const actor = { actorId: null, credentialId: "fixture-key", credentialKind: "project_key" };
    await expect(
      cancelSiteAuditRun("normal", run.publicId, { actorId: "missing-user" }),
    ).rejects.toThrow();
    expect(
      await fixture.db.siteAuditRun.findUniqueOrThrow({ where: { id: run.id } }),
    ).toMatchObject({ state: "queued", generation: 0 });
    await cancelSiteAuditRun("normal", run.publicId, actor);
    await cancelSiteAuditRun("normal", run.publicId, actor);
    await resumeSiteAuditRun("normal", run.publicId, actor);
    await resumeSiteAuditRun("normal", run.publicId, actor);
    const events = await fixture.db.auditLog.findMany({
      where: { targetId: run.publicId },
      orderBy: { action: "asc" },
    });
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      action: "site_audit.cancel",
      before: { state: "queued", generation: 0 },
      after: {
        state: "cancelled",
        generation: 0,
        credentialId: "fixture-key",
        credentialKind: "project_key",
      },
    });
    expect(events[1]).toMatchObject({
      action: "site_audit.resume",
      before: { state: "cancelled", generation: 0 },
      after: {
        state: "queued",
        generation: 1,
        credentialId: "fixture-key",
        credentialKind: "project_key",
      },
    });
    vi.unstubAllEnvs();
  });
});
