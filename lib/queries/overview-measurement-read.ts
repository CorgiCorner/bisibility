import "server-only";
import { prisma } from "@/lib/db/prisma";
import { isPublicIdOfType } from "@/lib/db/public-id";
import type { Prisma } from "@/lib/generated/prisma/client";
import { keywordMembershipSelect } from "@/lib/keywords/membership-select";
import { capturedObservationSelect } from "@/lib/observation/select";
import {
  RankReportCapacityError,
  RankReportSnapshotConflictError,
} from "@/lib/rank-reports/errors";
import { RANK_REPORT_HOST_LIMITS } from "@/lib/rank-reports/host-policy";

function snapshotKeywords(where: Prisma.KeywordWhereInput, asOf: Date) {
  return { AND: [where, { createdAt: { lte: asOf } }] };
}

/** Page targets, not the metric population. History includes every attempt in the frozen window. */
export async function readOverviewMeasurements(
  where: Prisma.KeywordWhereInput,
  _start: Date,
  asOf: Date,
  db: Prisma.TransactionClient = prisma,
) {
  const selected = snapshotKeywords(where, asOf);
  // A transaction owns one connection. Finish each query before starting another.
  const targetCount = await db.keyword.count({ where: selected });
  const checkCount = await db.rankCheck.count({
    where: { createdAt: { lte: asOf }, keyword: selected },
  });
  if (
    targetCount > RANK_REPORT_HOST_LIMITS.maxTargets ||
    checkCount > RANK_REPORT_HOST_LIMITS.maxChecks
  )
    throw new RankReportCapacityError();
  const select = {
    _count: { select: { rankChecks: { where: { status: { not: "deferred" } } } } },
    createdAt: true,
    device: true,
    id: true,
    projectId: true,
    locationId: true,
    locationRef: {
      select: { countryCode: true, displayName: true, languageCode: true, languageLabel: true },
    },
    publicId: true,
    text: true,
    rankChecks: {
      orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        publicId: true,
        updatedAt: true,
        checkedAt: true,
        createdAt: true,
        provider: true,
        normalizationVersion: true,
        observationRun: { select: capturedObservationSelect },
        position: true,
        previousPosition: true,
        requestedDepth: true,
        rankingUrl: true,
        status: true,
      },
      where: { createdAt: { lte: asOf } },
    },
    checkSchedule: { select: keywordMembershipSelect },
    schedule: {
      select: {
        cronExpression: true,
        frequency: true,
        jitterMinutes: true,
        nextCheckAt: true,
        timezone: true,
      },
    },
  } satisfies Prisma.KeywordSelect;
  const result: Array<Prisma.KeywordGetPayload<{ select: typeof select }>> = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await db.keyword.findMany({
      where: selected,
      select,
      orderBy: { id: "asc" },
      take: 500,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (page.some((keyword) => keyword.rankChecks.some((check) => check.updatedAt > asOf)))
      throw new RankReportSnapshotConflictError();
    result.push(
      ...page.map((keyword) => ({
        ...keyword,
        rankChecks: keyword.rankChecks.map((check) => ({ ...check, id: check.publicId })),
      })),
    );
    if (page.length < 500) return result;
    const next = page.at(-1)?.id;
    if (!next || next === cursor) throw new Error("Overview target cursor did not advance");
    cursor = next;
  }
}

export async function readOverviewFailedRun(
  db: Prisma.TransactionClient,
  projectId: string,
  where: Prisma.KeywordWhereInput,
  asOf: Date,
) {
  const visibleRun = { projectId, deletedAt: null, createdAt: { lte: asOf } };
  const visibleItem = { run: { is: visibleRun } };
  const select = { publicId: true } as const;
  const check = await db.rankCheck.findFirst({
    where: {
      keyword: snapshotKeywords(where, asOf),
      status: "failed",
      checkedAt: { lte: asOf },
      createdAt: { lte: asOf },
      OR: [{ run: { is: visibleRun } }, { runItem: { is: visibleItem } }],
    },
    orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
    select: {
      run: { select, where: visibleRun },
      runItem: { select: { run: { select } }, where: visibleItem },
    },
  });
  // Prefer the item association used by the run detail's target table.
  for (const id of [check?.runItem?.run.publicId, check?.run?.publicId]) {
    if (id && isPublicIdOfType(id, "rcr")) return id;
  }
  return null;
}
