import "server-only";

import { Context } from "@temporalio/activity";
import { prisma } from "../db/prisma";
import { crawlSiteAuditBatch } from "../site-audit/batch";
import { readAdmittedCrawlBudget } from "../site-audit/budget-extension";
import { interruptSiteAuditRun } from "../site-audit/interrupt";
import { notifySiteAuditCompletion } from "../site-audit/notify";
import { siteAuditNetworkTransport } from "../site-audit/origin-window";
import { createCrawlStore } from "../site-audit/pages-store";
import { runSiteAuditRecheck } from "../site-audit/recheck-worker";
import type { CrawlStopReason } from "../site-audit/run-contract";
import { siteAuditWorkerEnabled } from "../site-audit/worker-config";
import { heartbeatingActivity } from "./heartbeating-activity";

export async function failSiteAuditActivity(input: { runId: string; generation: number }) {
  const row = await interruptSiteAuditRun(prisma, input.runId, "failed", input.generation);
  if (row.generation !== input.generation)
    return {
      state: "cancelled" as const,
      pagesCrawled: row.pagesCrawled,
      stopReason: "cancelled" as const,
    };
  return {
    state: row.state as "failed" | "cancelled" | "stopped" | "complete" | "paused",
    pagesCrawled: row.pagesCrawled,
    stopReason: row.stopReason as CrawlStopReason | null,
  };
}

export async function notifySiteAuditCompletionActivity(input: { runId: string }) {
  await notifySiteAuditCompletion(input.runId);
}

export async function crawlSiteAuditBatchActivity(input: {
  runId: string;
  generation: number;
  findingRecheck?: boolean;
}) {
  if (!(await siteAuditWorkerEnabled())) {
    const row = await interruptSiteAuditRun(prisma, input.runId, "paused", input.generation);
    return { state: "paused" as const, pagesCrawled: row.pagesCrawled, stopReason: null };
  }
  if (input.findingRecheck)
    return heartbeatingActivity(
      { details: { runId: input.runId }, heartbeatMs: 10_000 },
      (signal) => runSiteAuditRecheck(input, signal),
    );
  return heartbeatingActivity({ details: { runId: input.runId }, heartbeatMs: 10_000 }, (signal) =>
    crawlSiteAuditBatch(input.runId, {
      store: createCrawlStore(prisma, input.generation),
      budget: readAdmittedCrawlBudget,
      transport: (claim) => siteAuditNetworkTransport(prisma, claim.projectId),
      signal,
      heartbeat: (pages) => {
        try {
          Context.current().heartbeat({ runId: input.runId, pages });
        } catch {
          /* Direct test invocation has no activity context. */
        }
      },
    }),
  );
}
