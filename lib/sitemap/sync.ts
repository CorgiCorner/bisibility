import "server-only";
import { prisma } from "@/lib/db/prisma";
import { fetchPublicDocument } from "@/lib/expected-url/public-document-fetch";
import type { Prisma } from "@/lib/generated/prisma/client";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { syncPauseSelection } from "@/lib/schedules/sync-pauses";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { emitSignal } from "@/lib/signals/emit";
import { SIGNAL_TYPES } from "@/lib/signals/types";
import { diffSitemapEntries } from "./diff";
import {
  MAX_CHILD_SITEMAPS,
  MAX_SITEMAP_ENTRIES,
  parseSitemapXml,
  type SitemapEntry,
} from "./parse";
import { contentHash, jsonEntries, SITEMAP_SNAPSHOT_RETENTION_DAYS } from "./snapshot";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
const USER_AGENT = "bisibility Sitemap Sync/1.0";
type ResolvedSitemap = {
  childSitemapCount: number;
  childSitemapsFetched: number;
  entries: SitemapEntry[];
  sitemapUrl: string;
  truncated: boolean;
  urlCount: number;
};
export type SyncSitemapForProjectResult =
  | {
      projectId: string;
      reason: "missing_domain" | "monitor_disabled" | "project_not_found" | "activation_required";
      status: "skipped";
    }
  | {
      projectId: string;
      sitemapUrl: string;
      status: "baseline" | "unchanged";
      truncated: boolean;
      urlCount: number;
    }
  | {
      addedCount: number;
      lastmodChangedCount: number;
      projectId: string;
      removedCount: number;
      signalId: string;
      sitemapUrl: string;
      snapshotId: string;
      status: "changed";
      truncated: boolean;
      urlCount: number;
    };
export type SyncSitemapForAllProjectsResult = {
  baselined: number;
  changed: number;
  failed: number;
  projects: number;
  pruned: number;
  skipped: number;
  unchanged: number;
};
export function sitemapUrlForDomain(domain: string) {
  return `https://${domain}/sitemap.xml`;
}
async function fetchSitemapXml(url: string) {
  return fetchPublicDocument({
    url,
    protocols: ["http:", "https:"],
    headers: { accept: "application/xml,text/xml,*/*;q=0.1", "user-agent": USER_AGENT },
    maxBytes: MAX_RESPONSE_BYTES,
    timeoutMs: FETCH_TIMEOUT_MS,
  });
}
function resolveChildUrl(childUrl: string, parentUrl: string) {
  const url = new URL(childUrl, parentUrl);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Child sitemap must use HTTP or HTTPS without credentials.");
  }
  return url.href;
}

function warnIfTruncated(projectId: string, sitemap: ResolvedSitemap) {
  if (!sitemap.truncated) return;
  console.warn("[sitemap] snapshot entries truncated", {
    childSitemapCount: sitemap.childSitemapCount,
    projectId,
    storedUrlCount: sitemap.entries.length,
    urlCount: sitemap.urlCount,
  });
}

async function resolveSitemap(projectId: string, sitemapUrl: string): Promise<ResolvedSitemap> {
  await assertRequestAccess(projectId);
  const document = await fetchSitemapXml(sitemapUrl);
  const root = parseSitemapXml(document.body);
  if (root.kind === "unknown") {
    throw new Error("Sitemap response is not a urlset or sitemapindex document");
  }
  if (root.kind !== "sitemapindex") {
    return {
      childSitemapCount: root.childSitemapCount,
      childSitemapsFetched: 0,
      entries: root.entries,
      sitemapUrl,
      truncated: root.truncated,
      urlCount: root.urlCount,
    };
  }

  const entries: SitemapEntry[] = [];
  let truncated = root.truncated;
  let urlCount = 0;
  let childSitemapsFetched = 0;

  for (const childUrl of root.childSitemapUrls.slice(0, MAX_CHILD_SITEMAPS)) {
    const remaining = MAX_SITEMAP_ENTRIES - entries.length;
    if (remaining <= 0) {
      truncated = true;
      break;
    }

    await assertRequestAccess(projectId);
    const child = parseSitemapXml(
      (await fetchSitemapXml(resolveChildUrl(childUrl, document.url))).body,
      {
        maxEntries: remaining,
      },
    );
    if (child.kind === "unknown") {
      throw new Error("Child sitemap response is not a urlset or sitemapindex document");
    }
    childSitemapsFetched += 1;
    urlCount += child.urlCount;
    truncated = truncated || child.truncated || child.kind === "sitemapindex";
    if (child.kind === "urlset") {
      entries.push(...child.entries);
    }
  }

  return {
    childSitemapCount: root.childSitemapCount,
    childSitemapsFetched,
    entries,
    sitemapUrl,
    truncated,
    urlCount,
  };
}

function changedPayload(diff: ReturnType<typeof diffSitemapEntries>, sitemap: ResolvedSitemap) {
  return {
    added: diff.added.slice(0, 20),
    addedCount: diff.added.length,
    lastmodChangedCount: diff.lastmodChanged.length,
    removed: diff.removed.slice(0, 20),
    removedCount: diff.removed.length,
    ...(sitemap.truncated
      ? {
          storedUrlCount: sitemap.entries.length,
          truncated: true,
          urlCount: sitemap.urlCount,
        }
      : {}),
  };
}

export async function syncSitemapForProject(
  projectId: string,
  now: Date = new Date(),
): Promise<SyncSitemapForProjectResult> {
  const project = await prisma.project.findFirst({
    select: { domain: true, id: true, syncPauses: syncPauseSelection("sitemap_fetch") },
    where: { OR: [{ id: projectId }, { publicId: projectId }] },
  });
  if (!project) return { projectId, reason: "project_not_found", status: "skipped" };
  if (project.syncPauses.length > 0)
    return { projectId: project.id, reason: "monitor_disabled", status: "skipped" };
  const projectDomain = trackedProjectDomain(project.domain);
  if (!projectDomain) return { projectId: project.id, reason: "missing_domain", status: "skipped" };

  const sitemap = await resolveSitemap(project.id, sitemapUrlForDomain(projectDomain)).catch(
    (error: unknown) => {
      if (isActivationRequiredError(error)) return null;
      throw error;
    },
  );
  if (!sitemap) return { projectId: project.id, reason: "activation_required", status: "skipped" };
  warnIfTruncated(project.id, sitemap);
  const latest = await prisma.sitemapSnapshot.findFirst({
    orderBy: { fetchedAt: "desc" },
    select: { complete: true, contentHash: true, entries: true, id: true },
    where: { projectId: project.id, sitemapUrl: sitemap.sitemapUrl },
  });
  const hash = contentHash(sitemap.entries);
  const snapshotData = {
    complete: !sitemap.truncated,
    contentHash: hash,
    entries: sitemap.entries as Prisma.InputJsonValue,
    fetchedAt: now,
    projectId: project.id,
    sitemapUrl: sitemap.sitemapUrl,
    urlCount: sitemap.urlCount,
  };

  if (!latest) {
    await prisma.sitemapSnapshot.create({ data: snapshotData });
    return {
      projectId: project.id,
      sitemapUrl: sitemap.sitemapUrl,
      status: "baseline",
      truncated: sitemap.truncated,
      urlCount: sitemap.urlCount,
    };
  }
  if (latest.contentHash === hash) {
    const refreshEntries =
      latest.complete !== snapshotData.complete ||
      jsonEntries(latest.entries).length !== sitemap.entries.length;
    await prisma.sitemapSnapshot.updateMany({
      where: { id: latest.id, projectId: project.id, contentHash: hash, fetchedAt: { lt: now } },
      data: {
        fetchedAt: now,
        complete: !sitemap.truncated,
        urlCount: sitemap.urlCount,
        ...(refreshEntries ? { entries: snapshotData.entries } : {}),
      },
    });
    return {
      projectId: project.id,
      sitemapUrl: sitemap.sitemapUrl,
      status: "unchanged",
      truncated: sitemap.truncated,
      urlCount: sitemap.urlCount,
    };
  }

  const diff = diffSitemapEntries(jsonEntries(latest.entries), sitemap.entries);
  const { signal, snapshot } = await prisma.$transaction(async (tx) => {
    const snapshot = await tx.sitemapSnapshot.create({ data: snapshotData });
    const signal = await emitSignal(
      {
        happenedAt: now,
        payload: changedPayload(diff, sitemap),
        projectId: project.id,
        severity: "info",
        source: "sitemap",
        type: SIGNAL_TYPES.sitemapChanged,
        url: sitemap.sitemapUrl,
      },
      tx,
    );
    return { signal, snapshot };
  });

  return {
    addedCount: diff.added.length,
    lastmodChangedCount: diff.lastmodChanged.length,
    projectId: project.id,
    removedCount: diff.removed.length,
    signalId: signal.id,
    sitemapUrl: sitemap.sitemapUrl,
    snapshotId: snapshot.id,
    status: "changed",
    truncated: sitemap.truncated,
    urlCount: sitemap.urlCount,
  };
}

export async function pruneOldSitemapSnapshots(now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - SITEMAP_SNAPSHOT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const result = await prisma.sitemapSnapshot.deleteMany({ where: { fetchedAt: { lt: cutoff } } });
  return result.count;
}

export async function syncSitemapForAllProjects(
  now: Date = new Date(),
): Promise<SyncSitemapForAllProjectsResult> {
  const projects = await prisma.project.findMany({
    select: { id: true },
    where: { domain: { not: "" }, syncPauses: { none: { kind: "sitemap_fetch" } } },
  });
  const summary = {
    baselined: 0,
    changed: 0,
    failed: 0,
    projects: projects.length,
    pruned: 0,
    skipped: 0,
    unchanged: 0,
  };

  for (const project of projects) {
    try {
      const result = await syncSitemapForProject(project.id, now);
      if (result.status === "baseline") summary.baselined += 1;
      if (result.status === "changed") summary.changed += 1;
      if (result.status === "skipped") summary.skipped += 1;
      if (result.status === "unchanged") summary.unchanged += 1;
    } catch (error) {
      summary.failed += 1;
      console.error("[sitemap] sync failed", { error, projectId: project.id });
    }
  }

  summary.pruned = await pruneOldSitemapSnapshots(now);
  return summary;
}
