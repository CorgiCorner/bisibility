import "server-only";

import { WorkflowExecutionAlreadyStartedError, WorkflowNotFoundError } from "@temporalio/client";
import { WorkflowIdReusePolicy } from "@temporalio/common";
import { prisma } from "../db/prisma";
import type { Prisma } from "../generated/prisma/client";
import { interruptSiteAuditRun } from "../site-audit/interrupt";
import { pruneSiteAuditOriginWindows } from "../site-audit/origin-window";
import { SITE_AUDIT_RECHECK_KIND } from "../site-audit/recheck-contract";
import { purgeExpiredSiteAudits } from "../site-audit/retention-purge";
import {
  siteAuditDedicatedQueueEnabled,
  siteAuditWorkerEnabled,
} from "../site-audit/worker-config";
import { siteAuditTaskQueue, TEMPORAL_TASK_QUEUE } from "./deployment-config";
import { getSchedulerTemporalClient } from "./scheduler-client";

type AuditIntent = {
  id: string;
  generation: number;
  workflowId: string;
  dispatchAfter: Date;
  kind: string;
};

const CLOSED_AUDIT_WORKFLOW_STATES = [
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "TERMINATED",
  "TIMED_OUT",
];

export async function claimStaleCrawlWorkflows(db: Prisma.TransactionClient, limit = 25) {
  return db.$queryRaw<Pick<AuditIntent, "id" | "generation" | "workflowId">[]>`
    WITH picked AS (
      SELECT id FROM site_audit_runs
      WHERE state = 'running' AND "workflowId" IS NOT NULL
        AND COALESCE("lastHeartbeatAt", "createdAt") <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '5 minutes'
        AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'))
        AND ("dispatchAfter" IS NULL OR "dispatchAfter" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'))
      ORDER BY COALESCE("dispatchAfter", "createdAt"), "createdAt", id
      LIMIT ${limit} FOR UPDATE SKIP LOCKED
    )
    UPDATE site_audit_runs run
    SET "dispatchAfter" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '5 minutes'
    FROM picked WHERE run.id = picked.id
    RETURNING run.id, run.generation, run."workflowId"
  `;
}

export async function claimSiteAuditIntents(db: Prisma.TransactionClient, limit = 25) {
  return db.$queryRaw<AuditIntent[]>`
    WITH due AS (
      SELECT run.id, run.priority, run."createdAt", project."ownerId", turn."servedAt",
             row_number() OVER (
               PARTITION BY project."ownerId", run.priority ORDER BY run."createdAt", run.id
             ) AS round
      FROM site_audit_runs run JOIN projects project ON project.id = run."projectId"
      LEFT JOIN site_audit_dispatch_turns turn ON turn."ownerId" = project."ownerId" AND turn.priority = run.priority
      WHERE run.state = 'queued'
        AND (run."workflowId" IS NULL OR run."dispatchAfter" IS NULL OR run."dispatchAfter" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'))
    ), picked AS (
      SELECT run.id, due.round, due."ownerId", due."servedAt"
      FROM due JOIN site_audit_runs run ON run.id = due.id
      WHERE run.state = 'queued'
        AND (run."workflowId" IS NULL OR run."dispatchAfter" IS NULL OR run."dispatchAfter" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'))
      ORDER BY due.priority, due.round, due."servedAt" NULLS FIRST, due."createdAt", due.id
      LIMIT ${limit}
      FOR UPDATE OF run SKIP LOCKED
    ), leased AS (
      UPDATE site_audit_runs run
      SET "workflowId" = 'site-audit:' || run.id || ':' || run.generation,
          "dispatchAfter" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '30 seconds'
      FROM picked WHERE run.id = picked.id
      RETURNING run.id, run.generation, run."workflowId", run."dispatchAfter",
                run."reportId", run.priority, run."createdAt", picked.round, picked."ownerId", picked."servedAt"
    ), served AS (
      INSERT INTO site_audit_dispatch_turns ("ownerId", priority, "servedAt")
      SELECT DISTINCT leased."ownerId", leased.priority, CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      FROM leased ORDER BY leased."ownerId", leased.priority
      ON CONFLICT ("ownerId", priority) DO UPDATE SET "servedAt" =
        GREATEST(site_audit_dispatch_turns."servedAt", EXCLUDED."servedAt")
    )
    SELECT leased.id, leased.generation, leased."workflowId", leased."dispatchAfter", report.kind
    FROM leased JOIN agent_reports report ON report.id = leased."reportId"
    ORDER BY leased.priority, leased.round, leased."servedAt" NULLS FIRST, leased."createdAt", leased.id
  `;
}

export async function acknowledgeSiteAuditIntent(db: Prisma.TransactionClient, run: AuditIntent) {
  // Leave time for the workflow's first activity to claim the row. A retry uses the same workflow ID.
  await db.siteAuditRun.updateMany({
    where: {
      id: run.id,
      generation: run.generation,
      state: "queued",
      dispatchAfter: run.dispatchAfter,
    },
    data: { dispatchAfter: new Date(run.dispatchAfter.getTime() + 300_000) },
  });
}

async function reconcileStalledCrawls(
  client: Awaited<ReturnType<typeof getSchedulerTemporalClient>>,
) {
  const stale = await claimStaleCrawlWorkflows(prisma);
  await Promise.allSettled(
    stale.map(async (run) => {
      const handle = client.workflow.getHandle(run.workflowId);
      try {
        const { status } = await client.connection.withDeadline(Date.now() + 5_000, () =>
          handle.describe(),
        );
        if (!CLOSED_AUDIT_WORKFLOW_STATES.includes(status.name)) return;
      } catch (error) {
        if (!(error instanceof WorkflowNotFoundError)) {
          console.error("[site-audit] stale workflow lookup failed", { runId: run.id });
          return;
        }
      }
      await interruptSiteAuditRun(
        prisma,
        run.id,
        "failed",
        run.generation,
        undefined,
        run.workflowId,
      );
    }),
  );
}

export async function dispatchSiteAuditIntents(reconcile = false) {
  const enabled = await siteAuditWorkerEnabled();
  const taskQueue =
    enabled && (await siteAuditDedicatedQueueEnabled())
      ? siteAuditTaskQueue(TEMPORAL_TASK_QUEUE)
      : TEMPORAL_TASK_QUEUE;
  if (!enabled && !reconcile) return taskQueue;
  const client = await getSchedulerTemporalClient();
  const runs = enabled ? await claimSiteAuditIntents(prisma) : [];
  const dispatched = await Promise.allSettled(
    runs.map(async (run) => {
      try {
        await client.connection.withDeadline(Date.now() + 10_000, () =>
          client.workflow.start("siteAuditCrawlWorkflow", {
            workflowId: run.workflowId,
            taskQueue,
            args: [
              {
                runId: run.id,
                generation: run.generation,
                ...(run.kind === SITE_AUDIT_RECHECK_KIND ? { findingRecheck: true } : {}),
              },
            ],
            workflowIdReusePolicy: WorkflowIdReusePolicy.REJECT_DUPLICATE,
          }),
        );
      } catch (error) {
        if (!(error instanceof WorkflowExecutionAlreadyStartedError)) {
          console.error("[site-audit] intent start failed", { runId: run.id });
          return;
        }
        const handle = client.workflow.getHandle(run.workflowId);
        const { status } = await client.connection.withDeadline(Date.now() + 5_000, () =>
          handle.describe(),
        );
        if (CLOSED_AUDIT_WORKFLOW_STATES.includes(status.name)) {
          await interruptSiteAuditRun(
            prisma,
            run.id,
            "failed",
            run.generation,
            undefined,
            run.workflowId,
          );
          return;
        }
      }
      await acknowledgeSiteAuditIntent(prisma, run);
    }),
  );
  for (const [index, result] of dispatched.entries()) {
    if (result.status === "rejected")
      console.error("[site-audit] intent reconciliation failed", { runId: runs[index].id });
  }
  if (reconcile) {
    await reconcileStalledCrawls(client);
    await pruneSiteAuditOriginWindows(prisma);
    await purgeExpiredSiteAudits(prisma);
  }
  return taskQueue;
}

export function startSiteAuditIntentProcessor() {
  let active: Promise<void> | null = null;
  let reconcileAfter = 0;
  let lastQueue: string | undefined;
  const sweep = () => {
    if (active) return;
    const now = Date.now();
    const reconcile = now >= reconcileAfter;
    if (reconcile) reconcileAfter = now + 60_000;
    active = dispatchSiteAuditIntents(reconcile)
      .then((taskQueue) => {
        if (lastQueue === taskQueue) return;
        lastQueue = taskQueue;
        console.info("[site-audit] dispatch queue active", { taskQueue });
      })
      .catch(() => console.error("[site-audit] intent dispatch failed"))
      .finally(() => {
        active = null;
      });
  };
  const timer = setInterval(sweep, 2_000);
  timer.unref();
  sweep();
  return {
    async close() {
      clearInterval(timer);
      await active;
    },
  };
}
