-- A triggered alert is about a keyword or about another subject named by a neutral key.
-- Later subject kinds are added as enum values and CHECK branches, not new columns.
-- The type is created here with both labels, so this transaction may use them at once.
CREATE TYPE "AlertSubjectKind" AS ENUM ('keyword', 'search_property');

-- Labels added to existing enums cannot be used in this transaction and are not referenced below.
ALTER TYPE "AlertConditionType" ADD VALUE 'ai_search_metric_change';
ALTER TYPE "AlertTargetType" ADD VALUE 'search_property';

CREATE TYPE "AlertMetric" AS ENUM ('clicks', 'impressions', 'ctr');
CREATE TYPE "AlertDirection" AS ENUM ('drop', 'rise');

ALTER TABLE "alert_rules"
  ADD COLUMN "targetKey" TEXT,
  ADD COLUMN "metric" "AlertMetric",
  ADD COLUMN "direction" "AlertDirection",
  ADD COLUMN "windowDays" INTEGER,
  ADD COLUMN "minVolume" INTEGER,
  ADD CONSTRAINT "alert_rules_metric_params_check" CHECK (
    ("metric" IS NULL AND "direction" IS NULL AND "windowDays" IS NULL AND "minVolume" IS NULL)
    OR (
      "metric" IS NOT NULL AND "direction" IS NOT NULL
      AND "windowDays" IS NOT NULL AND "windowDays" IN (7, 28)
      AND "minVolume" IS NOT NULL AND "minVolume" >= 0
    )
  );

-- Existing rows and inserts from code without the column take the keyword default and
-- already carry a keyword, so the constraint validates them without a backfill. Every
-- branch tests NULL explicitly so none can evaluate to UNKNOWN, and a kind without a
-- branch is rejected. A keyword row keeps rankCheckId nullable for its SET NULL key.
ALTER TABLE "triggered_alerts"
  ALTER COLUMN "keywordId" DROP NOT NULL,
  ADD COLUMN "subjectKind" "AlertSubjectKind" NOT NULL DEFAULT 'keyword',
  ADD COLUMN "subjectKey" TEXT,
  ADD COLUMN "subjectScope" TEXT,
  ADD COLUMN "occurrenceKey" TEXT,
  ADD COLUMN "evidenceMetric" "AlertMetric",
  ADD COLUMN "evidenceDirection" "AlertDirection",
  ADD CONSTRAINT "triggered_alerts_subject_check" CHECK (
    (
      "subjectKind" = 'keyword'
      AND "keywordId" IS NOT NULL
      AND "subjectKey" IS NULL
      AND "subjectScope" IS NULL
      AND "occurrenceKey" IS NULL
    )
    OR (
      "subjectKind" = 'search_property'
      AND "keywordId" IS NULL
      AND "rankCheckId" IS NULL
      AND "subjectKey" IS NOT NULL
      AND "subjectScope" IS NOT NULL
      AND "occurrenceKey" IS NOT NULL
    )
  );

-- Keyword events keep their keyword and rank-check key. The scope is required for every
-- other kind, so NULLs cannot bypass this key. Prisma does not model partial indexes;
-- the migration diff contract verifies it.
CREATE UNIQUE INDEX "triggered_alerts_subject_occurrence_key"
  ON "triggered_alerts"("ruleId", "subjectKind", "subjectKey", "subjectScope", "occurrenceKey")
  WHERE "subjectKind" <> 'keyword';

CREATE INDEX "triggered_alerts_createdAt_idx" ON "triggered_alerts"("createdAt");

CREATE TABLE "triggered_alert_items" (
  "id" TEXT PRIMARY KEY,
  "triggeredAlertId" TEXT NOT NULL REFERENCES "triggered_alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "ruleId" TEXT NOT NULL,
  "subjectScope" TEXT NOT NULL,
  "itemKey" TEXT NOT NULL,
  "itemKeyHash" CHAR(64) NOT NULL,
  "position" INTEGER NOT NULL,
  "earlierValue" DOUBLE PRECISION NOT NULL,
  "laterValue" DOUBLE PRECISION NOT NULL,
  "earlierVolume" DOUBLE PRECISION NOT NULL,
  "changeRatio" DOUBLE PRECISION NOT NULL,
  CONSTRAINT "triggered_alert_items_position_check" CHECK ("position" > 0),
  CONSTRAINT "triggered_alert_items_key_hash_check" CHECK (
    "itemKeyHash" = encode(sha256(convert_to("itemKey", 'UTF8')), 'hex')
  )
);

-- A URL can exceed the B-tree tuple size. Index its digest and keep the original text.
CREATE UNIQUE INDEX "triggered_alert_items_triggeredAlertId_itemKeyHash_key"
  ON "triggered_alert_items"("triggeredAlertId", "itemKeyHash");
CREATE INDEX "triggered_alert_items_ruleId_subjectScope_itemKeyHash_idx"
  ON "triggered_alert_items"("ruleId", "subjectScope", "itemKeyHash");
CREATE INDEX "triggered_alert_items_triggeredAlertId_position_idx"
  ON "triggered_alert_items"("triggeredAlertId", "position");

CREATE TYPE "AlertEvaluationOutcome" AS ENUM (
  'fired', 'no_match', 'skipped_invalid_params', 'skipped_incomplete_data',
  'skipped_cooldown_only', 'duplicate_prevented', 'failed'
);

CREATE TABLE "alert_evaluation_runs" (
  "id" TEXT PRIMARY KEY,
  "ruleId" TEXT NOT NULL REFERENCES "alert_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "projectId" TEXT NOT NULL,
  "conditionType" "AlertConditionType" NOT NULL,
  "propertyKey" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL,
  "finishedAt" TIMESTAMP(3) NOT NULL,
  "outcome" "AlertEvaluationOutcome" NOT NULL,
  "periodEnd" DATE,
  "matchingItemCount" INTEGER NOT NULL DEFAULT 0,
  "storedItemCount" INTEGER NOT NULL DEFAULT 0,
  "evidenceBytes" INTEGER,
  "errorCode" VARCHAR(32)
);

CREATE INDEX "alert_evaluation_runs_finishedAt_idx"
  ON "alert_evaluation_runs"("finishedAt");
CREATE INDEX "alert_evaluation_runs_ruleId_finishedAt_idx"
  ON "alert_evaluation_runs"("ruleId", "finishedAt");
