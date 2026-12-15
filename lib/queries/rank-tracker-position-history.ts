import "server-only";

import { prisma } from "@/lib/db/prisma";
import { determinate, qualifyMeasurement } from "@/lib/rank-measurements/qualify";
import {
  type RecordedMeasurementCheck,
  recordedMeasurement,
} from "@/lib/rank-measurements/recorded-check";

export type PositionHistoryDayPoint = {
  date: string;
  top3: number;
  top4_10: number;
  top11_20: number;
  top21_50: number;
  pos51Plus: number;
};

type PositionCheckRow = {
  checkedAt: Date;
  id?: string;
  keywordId: string;
  position: number | null;
};

export type RawPositionHistoryRow = {
  id: string;
  keywordId: string;
  keywordPublicId: string;
  position: number | null;
  checkedAt: Date;
  createdAt: Date;
  normalizationVersion: string | null;
  requestedDepth: number | null;
  status: string;
  provider: string | null;
  comparisonAllowed?: boolean | null;
  headTargetRevisionId: string | null;
  obsProjectId: string | null;
  obsCompleteness: string | null;
  obsConfiguredScope: unknown;
  obsEffectiveScope: unknown;
  obsRequestPolicy: unknown;
  obsProvider: string | null;
  obsSurface: string | null;
  obsEngine: string | null;
  obsCreatedAt: Date | null;
};

export function qualifyPositionHistoryChecks(
  rows: readonly RawPositionHistoryRow[],
  options: { projectId: string; asOf: Date },
): PositionCheckRow[] {
  type Candidate = {
    row: RawPositionHistoryRow;
    observedAt: Date | null;
    sortTime: number;
    comparisonKey: string | null;
    position: number | null;
    admissible: boolean;
  };
  const byKeyword = new Map<string, Candidate[]>();

  for (const row of rows) {
    if (row.createdAt > options.asOf) continue;
    const observationAvailable =
      row.obsCompleteness !== null &&
      (row.obsCreatedAt === null || row.obsCreatedAt <= options.asOf);
    const check: RecordedMeasurementCheck = {
      id: row.id,
      createdAt: row.createdAt,
      checkedAt: row.checkedAt,
      normalizationVersion: row.normalizationVersion,
      position: row.position,
      requestedDepth: row.requestedDepth,
      status: row.status,
      provider: row.provider,
      observationRun: observationAvailable
        ? {
            projectId: row.obsProjectId ?? undefined,
            completeness: row.obsCompleteness ?? "",
            configuredScope: row.obsConfiguredScope,
            effectiveScope: row.obsEffectiveScope,
            requestPolicy: row.obsRequestPolicy,
            provider: row.obsProvider ?? undefined,
            surface: row.obsSurface ?? undefined,
            engine: row.obsEngine ?? undefined,
            createdAt: row.obsCreatedAt ?? undefined,
          }
        : null,
    };
    const evidence = recordedMeasurement(
      check,
      row.keywordPublicId || row.keywordId,
      options.projectId,
    );
    if (evidence.recordedAt > options.asOf || evidence.execution !== "completed") continue;
    const qualified = qualifyMeasurement(evidence, {
      asOf: options.asOf,
      allowShallowPositive: true,
      freshForMs: null,
      horizon: 100,
      minimumRequestedDepth: 100,
      requireCurrentScope: false,
    });
    const admissible =
      row.comparisonAllowed !== false &&
      determinate(qualified) &&
      qualified.comparisonKey !== null &&
      evidence.observedAt !== null &&
      (!row.headTargetRevisionId ||
        evidence.effectiveScope?.targetRevision === row.headTargetRevisionId);
    const list = byKeyword.get(row.keywordId);
    const candidate: Candidate = {
      row,
      observedAt: evidence.observedAt,
      sortTime: (evidence.observedAt ?? evidence.recordedAt).getTime(),
      comparisonKey: qualified.comparisonKey,
      position: qualified.position,
      admissible,
    };
    if (list) list.push(candidate);
    else byKeyword.set(row.keywordId, [candidate]);
  }

  const accepted: PositionCheckRow[] = [];
  for (const list of byKeyword.values()) {
    list.sort((a, b) => b.sortTime - a.sortTime || b.row.id.localeCompare(a.row.id));
    const anchorIndex = list.findIndex((item) => item.admissible);
    if (anchorIndex < 0) continue;
    const activeComparisonKey = list[anchorIndex]?.comparisonKey;
    if (!activeComparisonKey) continue;
    const contiguous: PositionCheckRow[] = [];
    for (let i = anchorIndex; i < list.length; i += 1) {
      const item = list[i];
      if (
        !item ||
        !item.admissible ||
        item.comparisonKey !== activeComparisonKey ||
        !item.observedAt
      ) {
        break;
      }
      contiguous.push({
        id: item.row.id,
        keywordId: item.row.keywordId,
        position: item.position,
        checkedAt: item.observedAt,
      });
    }
    accepted.push(...contiguous.reverse());
  }
  return accepted;
}

function utcDayStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addUtcDays(dayStart: Date, delta: number): Date {
  return new Date(dayStart.getTime() + delta * 86_400_000);
}

function dayIso(dayStart: Date): string {
  return dayStart.toISOString().slice(0, 10);
}

export function buildPositionHistorySeries(
  checks: readonly PositionCheckRow[],
  options: { asOf?: Date; days?: number } = {},
): PositionHistoryDayPoint[] {
  const days = Math.max(1, Math.min(365, Math.trunc(options.days ?? 90)));
  const endDay = utcDayStart(options.asOf ?? new Date());
  const startDay = addUtcDays(endDay, -(days - 1));

  const byKeyword = new Map<string, PositionCheckRow[]>();
  for (const check of checks) {
    const list = byKeyword.get(check.keywordId);
    if (list) list.push(check);
    else byKeyword.set(check.keywordId, [check]);
  }

  const points: PositionHistoryDayPoint[] = Array.from({ length: days }, (_, index) => ({
    date: dayIso(addUtcDays(startDay, index)),
    top3: 0,
    top4_10: 0,
    top11_20: 0,
    top21_50: 0,
    pos51Plus: 0,
  }));
  const dayEnds = Array.from({ length: days }, (_, index) =>
    addUtcDays(startDay, index + 1).getTime(),
  );

  for (const kwChecks of byKeyword.values()) {
    const sorted = [...kwChecks].sort(
      (a, b) =>
        a.checkedAt.getTime() - b.checkedAt.getTime() || (a.id ?? "").localeCompare(b.id ?? ""),
    );
    let idx = 0;
    let currentPos: number | null = null;
    for (let dayIndex = 0; dayIndex < days; dayIndex += 1) {
      const endMs = dayEnds[dayIndex];
      while (idx < sorted.length && sorted[idx].checkedAt.getTime() < endMs) {
        const pos = sorted[idx].position;
        currentPos = typeof pos === "number" && pos > 0 ? pos : null;
        idx += 1;
      }
      if (currentPos === null) continue;
      const point = points[dayIndex];
      if (currentPos <= 3) point.top3 += 1;
      else if (currentPos <= 10) point.top4_10 += 1;
      else if (currentPos <= 20) point.top11_20 += 1;
      else if (currentPos <= 50) point.top21_50 += 1;
      else if (currentPos <= 100) point.pos51Plus += 1;
    }
  }

  return points;
}

export async function getRankTrackerListPositionHistory(
  projectId: string,
  list: {
    mode: string;
    selectedKeywordIds?: readonly string[];
    query: { reportScope?: { asOf?: string | null; view?: string | null } | null };
  },
): Promise<PositionHistoryDayPoint[]> {
  if (list.mode !== "flat-server" && list.mode !== "grouped-server") return [];
  const view = list.query.reportScope?.view;
  if (view && view !== "general") return [];
  return getRankTrackerPositionHistory(projectId, list.selectedKeywordIds ?? [], {
    asOf: list.query.reportScope?.asOf ? new Date(list.query.reportScope.asOf) : undefined,
    days: 90,
  }).catch((error) => {
    console.error("[rank-tracker] Failed to load position history", error);
    return [];
  });
}

export async function getRankTrackerPositionHistory(
  projectId: string,
  keywordPublicIds: readonly string[],
  options: { asOf?: Date; days?: number } = {},
): Promise<PositionHistoryDayPoint[]> {
  if (keywordPublicIds.length === 0) return [];
  const days = Math.max(1, Math.min(365, Math.trunc(options.days ?? 90)));
  const asOf = options.asOf ?? new Date();
  const windowStart = addUtcDays(utcDayStart(asOf), -(days - 1));
  const baselineWindowStart = addUtcDays(windowStart, -365);
  const rows = await prisma.$queryRaw<RawPositionHistoryRow[]>`
    WITH target_keywords AS (
      SELECT id, "publicId"
      FROM "keywords"
      WHERE "projectId" = ${projectId}
        AND "publicId" = ANY(${[...keywordPublicIds]}::text[])
        AND "archivedAt" IS NULL
    )
    SELECT
      rc.id,
      rc."keywordId",
      tk."publicId" AS "keywordPublicId",
      rc.position,
      rc."checkedAt",
      rc."createdAt",
      rc."normalizationVersion",
      rc."requestedDepth",
      rc.status,
      rc.provider,
      rc."comparisonAllowed",
      mdh."targetRevisionId" AS "headTargetRevisionId",
      ob."projectId" AS "obsProjectId",
      ob.completeness AS "obsCompleteness",
      ob."configuredScope" AS "obsConfiguredScope",
      ob."effectiveScope" AS "obsEffectiveScope",
      ob."requestPolicy" AS "obsRequestPolicy",
      ob.provider AS "obsProvider",
      ob.surface AS "obsSurface",
      ob.engine AS "obsEngine",
      ob."createdAt" AS "obsCreatedAt"
    FROM "rank_checks" rc
    JOIN target_keywords tk ON tk.id = rc."keywordId"
    LEFT JOIN "observation_runs" ob
      ON ob."rankCheckId" = rc.id
      AND ob."projectId" = ${projectId}
      AND ob."createdAt" <= ${asOf}
    LEFT JOIN "measurement_definition_heads" mdh
      ON mdh."projectId" = ${projectId} AND mdh."keywordId" = tk.id
    WHERE rc.status = 'completed'
      AND rc."createdAt" <= ${asOf}
      AND rc."checkedAt" >= ${baselineWindowStart}
      AND rc."checkedAt" <= ${asOf}
    ORDER BY rc."keywordId" ASC, rc."checkedAt" ASC, rc.id ASC
  `;
  const qualified = qualifyPositionHistoryChecks(rows, { projectId, asOf });
  return buildPositionHistorySeries(qualified, { asOf, days });
}
