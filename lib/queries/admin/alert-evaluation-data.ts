import "server-only";

import { AI_SEARCH_ALERT_MAX_ITEMS } from "@/lib/alerts/ai-search-evidence";
import { AI_SEARCH_METRIC_CHANGE } from "@/lib/alerts/ai-search-rule-params";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { ALERT_EVALUATION_OUTCOMES, ALERT_PROPERTY_STALE_DAYS } from "./alert-evaluation-types";

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;
const DAY_MS = 86_400_000;
const ADMIN_ALERT_DETAIL_LIMIT = 20;
const successful = Prisma.sql`('fired', 'no_match', 'skipped_cooldown_only', 'duplicate_prevented')`;

async function evaluationTotals(db: Db, now: Date, day: Date, week: Date) {
  const rows = await db.$queryRaw<
    {
      outcome: (typeof ALERT_EVALUATION_OUTCOMES)[number];
      dayCount: bigint;
      weekCount: bigint;
      dayCaps: bigint;
      weekCaps: bigint;
      maxBytes: number | null;
      p95Bytes: number | null;
      largestRule: string | null;
    }[]
  >(Prisma.sql`
    WITH recent AS MATERIALIZED (
      SELECT * FROM "alert_evaluation_runs"
      WHERE "finishedAt" >= ${week} AND "finishedAt" <= ${now}
        AND "conditionType" = ${AI_SEARCH_METRIC_CHANGE}::"AlertConditionType"
    ), weights AS (
      SELECT max("evidenceBytes") AS "maxBytes",
        percentile_disc(0.95) WITHIN GROUP (ORDER BY "evidenceBytes") AS "p95Bytes"
      FROM recent WHERE outcome = 'fired' AND "evidenceBytes" IS NOT NULL
    ), largest AS (
      SELECT rule."publicId" AS "largestRule"
      FROM recent JOIN "alert_rules" rule ON rule.id = recent."ruleId"
      WHERE outcome = 'fired' AND "evidenceBytes" IS NOT NULL
      ORDER BY "evidenceBytes" DESC, "finishedAt" DESC, recent.id
      LIMIT 1
    )
    SELECT outcome, count(*) FILTER (WHERE "finishedAt" >= ${day}) AS "dayCount",
      count(*) AS "weekCount",
      count(*) FILTER (WHERE "finishedAt" >= ${day}
        AND "storedItemCount" = ${AI_SEARCH_ALERT_MAX_ITEMS}
        AND "matchingItemCount" > "storedItemCount") AS "dayCaps",
      count(*) FILTER (WHERE "storedItemCount" = ${AI_SEARCH_ALERT_MAX_ITEMS}
        AND "matchingItemCount" > "storedItemCount") AS "weekCaps",
      weights.*, largest."largestRule"
    FROM recent CROSS JOIN weights LEFT JOIN largest ON true
    GROUP BY outcome, "maxBytes", "p95Bytes", "largestRule"
  `);
  const outcomes = ALERT_EVALUATION_OUTCOMES.map((outcome) => {
    const row = rows.find((r) => r.outcome === outcome);
    return {
      dayCount: Number(row?.dayCount ?? 0),
      outcome,
      weekCount: Number(row?.weekCount ?? 0),
    };
  });
  return {
    capDay: rows.reduce((total, row) => total + Number(row.dayCaps), 0),
    capWeek: rows.reduce((total, row) => total + Number(row.weekCaps), 0),
    aiWeight: {
      largestRule: rows[0]?.largestRule ?? null,
      maxBytes: rows[0]?.maxBytes ?? null,
      p95Bytes: rows[0]?.p95Bytes ?? null,
    },
    outcomes,
  };
}

async function keywordEvidenceWeight(db: Db, now: Date, week: Date) {
  const [row] = await db.$queryRaw<
    { maxBytes: number | null; p95Bytes: number | null }[]
  >(Prisma.sql`
    SELECT max(bytes) AS "maxBytes", percentile_disc(0.95) WITHIN GROUP (ORDER BY bytes) AS "p95Bytes"
    FROM (
      SELECT octet_length(payload::text) AS bytes
      FROM "triggered_alerts"
      WHERE "createdAt" >= ${week} AND "createdAt" <= ${now}
        AND "subjectKind" = 'keyword' AND payload IS NOT NULL
    ) evidence
  `);
  return row ?? { maxBytes: null, p95Bytes: null };
}

async function recentIssues(db: Db, now: Date, week: Date) {
  const rows = await db.$queryRaw<
    {
      id: string;
      rulePublicId: string;
      projectLabel: string;
      finishedAt: Date;
      outcome: "failed" | "skipped_invalid_params" | "fired";
      errorCode: string | null;
      matchingItemCount: number;
      storedItemCount: number;
    }[]
  >(Prisma.sql`
    SELECT run.id, rule."publicId" AS "rulePublicId", project.name AS "projectLabel",
      run."finishedAt", run.outcome, run."errorCode", run."matchingItemCount", run."storedItemCount"
    FROM "alert_evaluation_runs" run
    JOIN "alert_rules" rule ON rule.id = run."ruleId"
    JOIN "projects" project ON project.id = run."projectId"
    WHERE run."finishedAt" >= ${week} AND run."finishedAt" <= ${now}
      AND run."conditionType" = ${AI_SEARCH_METRIC_CHANGE}::"AlertConditionType"
      AND (run.outcome IN ('failed', 'skipped_invalid_params')
        OR (run.outcome = 'fired' AND run."storedItemCount" = ${AI_SEARCH_ALERT_MAX_ITEMS}
          AND run."matchingItemCount" > run."storedItemCount"))
    ORDER BY run."finishedAt" DESC, run.id
    LIMIT ${ADMIN_ALERT_DETAIL_LIMIT}
  `);
  return rows.map(({ finishedAt, ...row }) => ({ ...row, finishedAt: finishedAt.toISOString() }));
}

async function propertyFreshness(db: Db, now: Date) {
  const rows = await db.$queryRaw<
    {
      id: string;
      propertyKey: string;
      projectLabel: string;
      lastSuccess: Date | null;
    }[]
  >(Prisma.sql`
    WITH monitored AS (
      SELECT DISTINCT property."projectId", property."propertyKey"
      FROM "gsc_property_registry" property
      JOIN "alert_rules" rule ON rule."projectId" = property."projectId"
        AND rule."targetKey" = property."propertyKey"
      WHERE property.status = 'active' AND rule.enabled
        AND rule."targetType" = 'search_property'
        AND rule."conditionType" = ${AI_SEARCH_METRIC_CHANGE}::"AlertConditionType"
    ), history AS (
      SELECT run."projectId", run."propertyKey", max(run."finishedAt") AS "lastSuccess"
      FROM "alert_evaluation_runs" run
      WHERE run.outcome IN ${successful} AND run."finishedAt" <= ${now}
        AND run."conditionType" = ${AI_SEARCH_METRIC_CHANGE}::"AlertConditionType"
      GROUP BY run."projectId", run."propertyKey"
    )
    SELECT project.id AS id, monitored."propertyKey", project.name AS "projectLabel", history."lastSuccess"
    FROM monitored
    JOIN "projects" project ON project.id = monitored."projectId"
    LEFT JOIN history USING ("projectId", "propertyKey")
    ORDER BY history."lastSuccess" ASC NULLS FIRST, project.id, monitored."propertyKey"
  `);
  const staleBefore = now.getTime() - ALERT_PROPERTY_STALE_DAYS * DAY_MS;
  return rows.map(({ id, lastSuccess, ...row }) => ({
    ...row,
    id: `${id}:${row.propertyKey}`,
    lastSuccess: lastSuccess?.toISOString() ?? null,
    stale: lastSuccess !== null && lastSuccess.getTime() < staleBefore,
  }));
}

export async function readAdminAlertEvaluations(now: Date, db: Db = prisma) {
  const day = new Date(now.getTime() - DAY_MS);
  const week = new Date(now.getTime() - 7 * DAY_MS);
  const [totals, keywordWeight, issues, properties] = await Promise.all([
    evaluationTotals(db, now, day, week),
    keywordEvidenceWeight(db, now, week),
    recentIssues(db, now, week),
    propertyFreshness(db, now),
  ]);
  return { ...totals, keywordWeight, issues, properties };
}

export type AdminAlertEvaluations = Awaited<ReturnType<typeof readAdminAlertEvaluations>>;
