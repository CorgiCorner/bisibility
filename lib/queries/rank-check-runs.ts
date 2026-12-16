import "server-only";
import { ApiNotFoundError } from "@/lib/api/errors";
import { decodeCursor, encodeCursor } from "@/lib/api/pagination";
import { parseRankRunListQuery } from "@/lib/api/rank-run-list-query";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getRequestMonthlySpendCents } from "@/lib/queries/workspace-request-data";
import { loadSerpProviderChain } from "@/lib/rank-check/provider-chain-loader";
import { activeMarketLocationIds, runnableKeywordWhere } from "@/lib/rank-check/runnable";
import { RUN_STATUSES } from "@/lib/rank-check/runs/contract";
import { rankRunPaymentReceipt } from "@/lib/rank-check/runs/payment-receipt";
import { runUsage } from "@/lib/rank-check/runs/usage";
import { scheduledRunProjection, scheduleProviderId } from "./check-schedule-list";
import { ledgerActualCostCents, rankCheckRunLedgerActuals } from "./rank-check-run-accounting";
import {
  type RankCheckRunActor,
  type RankCheckRunRow,
  rankCheckRunDto,
  rankCheckRunSelect,
} from "./rank-check-run-dto";
import {
  findHistoryRunRows,
  skippedByRunPublicId,
  wasSkippedBeforeLaunch,
} from "./rank-check-run-history";
import { budgetForRuns, rankRunBlockedCounts, statusCsv } from "./rank-check-run-query-helpers";
import { rankCheckRunUsageGroups } from "./rank-check-run-usage";

async function rankCheckRunReadModel(
  row: RankCheckRunRow,
  skippedBy: RankCheckRunActor | null = null,
  budget: { capCents: number; spentCents: number } | null = null,
  blockedCount = 0,
) {
  const payment = await rankRunPaymentReceipt(row);
  const dto = {
    ...rankCheckRunDto(row, budget, blockedCount),
    skippedBy,
    ...(payment ? { payment } : {}),
  };
  const needsScheduleProjection =
    row.status === "planned" ||
    (row.status === "blocked" && row.launchedAt === null) ||
    wasSkippedBeforeLaunch(row);
  if (!needsScheduleProjection || !row.checkSchedule) return dto;

  const activeLocationIds = await activeMarketLocationIds(row.projectId, prisma);
  const keywords = await prisma.keyword.findMany({
    select: { device: true, locationId: true, text: true },
    where: {
      ...runnableKeywordWhere(activeLocationIds),
      checkScheduleId: row.checkSchedule.id,
    },
  });
  const providers = await loadSerpProviderChain(
    row.projectId,
    scheduleProviderId(row.checkSchedule.providerPolicy),
  );
  const projection = scheduledRunProjection(
    { ...row.checkSchedule, keywords },
    row.project.defaults?.serpDepth,
    providers[0],
  );
  return {
    ...dto,
    counts: {
      blocked: 0,
      cancelled: 0,
      completed: 0,
      deferred: 0,
      failed: 0,
      requested: projection.targetCount,
      skipped: 0,
      total: projection.targetCount,
    },
    estimatedCostCents: projection.estimatedCostCents ?? 0,
    nativeEstimate: projection.nativeEstimate,
    keywordCount: projection.keywordCount,
    targetCount: projection.targetCount,
  };
}

export async function listRankCheckRuns(
  projectId: string,
  url: URL,
  options: { includeUnlaunched?: boolean } = {},
) {
  const query = parseRankRunListQuery(url);
  const segment = query.segment ?? "history";
  const limit = query.limit ?? 50;
  const cursor = decodeCursor(query.cursor ?? null, "rcr");
  const statuses = statusCsv(query.status ?? null, RUN_STATUSES);
  const cursorDate = cursor ? new Date(cursor.t) : null;
  const cursorId = cursor?.public_id;
  const history = segment === "history";
  const includeUnlaunched = history && options.includeUnlaunched === true;
  const plannedStatuses = statuses?.filter(
    (candidate): candidate is "planned" | "blocked" =>
      candidate === "planned" || candidate === "blocked",
  );
  const status = history
    ? statuses
      ? { in: statuses }
      : undefined
    : { in: plannedStatuses ?? ["planned", "blocked"] };
  const keyset = cursorDate
    ? {
        OR: [
          { plannedFor: { gt: cursorDate } },
          { plannedFor: cursorDate, publicId: { gt: cursorId } },
        ],
      }
    : {};
  const rows = history
    ? await findHistoryRunRows(
        projectId,
        statuses,
        cursorDate && cursorId ? { id: cursorId, timestamp: cursorDate } : null,
        limit + 1,
        includeUnlaunched,
      )
    : await prisma.rankCheckRun.findMany({
        orderBy: [{ plannedFor: "asc" }, { publicId: "asc" }],
        select: rankCheckRunSelect,
        take: limit + 1,
        where: {
          projectId,
          deletedAt: null,
          status,
          launchedAt: null,
          plannedFor: { not: null },
          ...keyset,
        },
      });
  const page = rows.slice(0, limit);
  const skippedBy = await skippedByRunPublicId(page);
  const [usageGroups, ledgerActuals, blockedCounts] = await Promise.all([
    rankCheckRunUsageGroups(page.map((row) => row.id)),
    rankCheckRunLedgerActuals(
      projectId,
      page.map((row) => row.id),
    ),
    rankRunBlockedCounts(
      projectId,
      page.map((row) => row.id),
    ),
  ]);
  const budget = await budgetForRuns(
    page,
    page.some((row) => row.blockedReason === "budget_exhausted")
      ? await getRequestMonthlySpendCents(projectId)
      : null,
  );
  const last = page.at(-1);
  const timestamp = last
    ? history
      ? (last.launchedAt ?? last.finishedAt)
      : last.plannedFor
    : null;
  const cursorTimestamp = includeUnlaunched ? (last?.createdAt ?? null) : timestamp;
  const nextCursor =
    rows.length > limit && last && cursorTimestamp
      ? encodeCursor({ publicId: last.publicId, timestamp: cursorTimestamp }, "rcr")
      : null;
  return {
    data: await Promise.all(
      page.map(async (row) => {
        const ledger = ledgerActuals.get(row.id);
        return {
          ...(await rankCheckRunReadModel(
            row,
            skippedBy.get(row.publicId) ?? null,
            budget,
            blockedCounts.get(row.id) ?? 0,
          )),
          costCents: ledgerActualCostCents(ledger, row.costCents),
          usage: runUsage(
            { ...row, startedTargets: row._count.items },
            usageGroups.get(row.id) ?? [],
            ledger,
          ),
        };
      }),
    ),
    nextCursor,
  };
}

export async function getRankCheckRunCount(projectId: string) {
  return prisma.rankCheckRun.count({
    where: { launchedAt: { not: null }, projectId, deletedAt: null },
  });
}

export async function getRankCheckRun(projectId: string, publicId: string) {
  const row = await prisma.rankCheckRun.findFirst({
    select: rankCheckRunSelect,
    where: { projectId, publicId, deletedAt: null },
  });
  if (!row) throw new ApiNotFoundError("Rank-check run not found.");
  const skippedBy = await skippedByRunPublicId([row]);
  const [usageGroups, ledgerActuals, blockedCounts] = await Promise.all([
    rankCheckRunUsageGroups([row.id]),
    rankCheckRunLedgerActuals(projectId, [row.id]),
    rankRunBlockedCounts(projectId, [row.id]),
  ]);
  const budget = await budgetForRuns(
    [row],
    row.blockedReason === "budget_exhausted" ? await getRequestMonthlySpendCents(projectId) : null,
  );
  const ledger = ledgerActuals.get(row.id);
  const childRuns = await prisma.rankCheckRun.findMany({
    where: { projectId, parentRunId: row.id, deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { publicId: "desc" }],
    select: { publicId: true, parentRelation: true },
  });
  return {
    childRuns: childRuns ?? [],
    ...(await rankCheckRunReadModel(
      row,
      skippedBy.get(row.publicId) ?? null,
      budget,
      blockedCounts.get(row.id) ?? 0,
    )),
    costCents: ledgerActualCostCents(ledger, row.costCents),
    executedProviders: [...new Set((usageGroups.get(row.id) ?? []).map((group) => group.provider))],
    selectionSpec: row.selectionSpec,
    usage: runUsage(
      { ...row, startedTargets: row._count.items },
      usageGroups.get(row.id) ?? [],
      ledger,
    ),
  };
}

export async function getRankCheckRunCommand(projectId: string, publicId: string) {
  const row = await prisma.rankCheckRun.findFirst({
    select: { id: true, orchestrationWorkflowId: true, publicId: true, status: true },
    where: { projectId, publicId, deletedAt: null },
  });
  if (!row) throw new ApiNotFoundError("Rank-check run not found.");
  return row;
}

export async function getRetryParentRun(projectId: string, publicId: string) {
  const row = await prisma.rankCheckRun.findFirst({
    select: {
      id: true,
      items: {
        select: { id: true, keyword: { select: { id: true, publicId: true } }, status: true },
      },
      project: { select: { domain: true, id: true, isSample: true } },
      publicId: true,
      status: true,
    },
    where: { projectId, publicId, deletedAt: null },
  });
  if (!row) throw new ApiNotFoundError("Rank-check run not found.");
  return row;
}

function scheduleSelect(activeLocationIds: Iterable<string>) {
  return {
    _count: { select: { keywords: { where: runnableKeywordWhere(activeLocationIds) } } },
    archivedAt: true,
    cronExpression: true,
    enabled: true,
    frequency: true,
    jitterMinutes: true,
    name: true,
    providerPolicy: true,
    publicId: true,
    serpDepth: true,
    timeOfDay: true,
    timezone: true,
  } satisfies Prisma.CheckScheduleSelect;
}

type ScheduleSource = Prisma.CheckScheduleGetPayload<{ select: ReturnType<typeof scheduleSelect> }>;

function scheduleDto(row: ScheduleSource) {
  const { _count, publicId, ...schedule } = row;
  return {
    ...schedule,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    keywordCount: _count.keywords,
    publicId,
  };
}

export async function listCheckSchedules(projectId: string) {
  const activeLocationIds = await activeMarketLocationIds(projectId, prisma);
  const rows = await prisma.checkSchedule.findMany({
    orderBy: [{ name: "asc" }, { publicId: "asc" }],
    select: scheduleSelect(activeLocationIds),
    where: { archivedAt: null, projectId },
  });
  return rows.map(scheduleDto);
}

export async function getCheckSchedule(projectId: string, publicId: string) {
  const activeLocationIds = await activeMarketLocationIds(projectId, prisma);
  const row = await prisma.checkSchedule.findFirst({
    select: scheduleSelect(activeLocationIds),
    where: { projectId, publicId },
  });
  if (!row) throw new ApiNotFoundError("Check schedule not found.");
  return scheduleDto(row);
}

export { listRankCheckRunItems } from "./rank-check-run-items";
