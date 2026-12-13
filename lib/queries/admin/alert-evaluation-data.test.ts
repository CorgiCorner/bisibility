import type { Prisma } from "@/lib/generated/prisma/client";
import { PGlite } from "@electric-sql/pglite";
import { expect, it, vi } from "vitest";
import { readAdminAlertEvaluations } from "./alert-evaluation-data";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

it("distinguishes recent outcomes, retained evidence, keyword weights and property freshness", async () => {
  const sql = new PGlite();
  try {
    await sql.exec(`
      CREATE TYPE "AlertConditionType" AS ENUM ('ai_search_metric_change');
      CREATE TABLE alert_rules (
        id text, "publicId" text, "projectId" text, "targetKey" text,
        "targetType" text, enabled boolean, "conditionType" "AlertConditionType"
      );
      CREATE TABLE projects (id text, name text);
      CREATE TABLE gsc_property_registry ("projectId" text, "propertyKey" text, status text);
      CREATE TABLE triggered_alerts ("subjectKind" text, "createdAt" timestamptz, payload jsonb);
      CREATE TABLE alert_evaluation_runs (
        id text, "ruleId" text, "projectId" text, "propertyKey" text,
        "conditionType" "AlertConditionType" DEFAULT 'ai_search_metric_change',
        "finishedAt" timestamptz, outcome text, "matchingItemCount" int, "storedItemCount" int,
        "evidenceBytes" int, "errorCode" text
      );

      INSERT INTO projects VALUES ('project', 'Example');
      INSERT INTO gsc_property_registry VALUES
        ('project', 'sc-domain:example.com','active'), ('project', 'sc-domain:example.org','active');
      INSERT INTO alert_rules VALUES
        ('rule','alr_a00000000000000000000000','project','sc-domain:example.com','search_property', true, 'ai_search_metric_change'),
        ('disabled','alr_b00000000000000000000000','project','sc-domain:example.org','search_property', false, 'ai_search_metric_change');
      INSERT INTO triggered_alerts VALUES
        ('keyword', '2026-10-25T00:00:00Z', '{"note":"é"}'),
        ('keyword', '2026-10-01T00:00:00Z', to_jsonb(repeat('x', 500))),
        ('keyword', '2026-10-27T00:00:00Z', to_jsonb(repeat('x', 500))),
        ('search_property', '2026-10-25T00:00:00Z', to_jsonb(repeat('y', 500)));
      INSERT INTO alert_evaluation_runs
        (id, "ruleId", "projectId", "propertyKey", "finishedAt", outcome,
         "matchingItemCount", "storedItemCount", "evidenceBytes", "errorCode")
      VALUES
        ('cap','rule','project','sc-domain:example.com','2026-10-22T00:00:00Z','fired',5100,5000,312,NULL),
        ('small','rule','project','sc-domain:example.com','2026-10-20T00:00:00Z','fired',1,1,289,NULL),
        ('failure','rule','project','sc-domain:example.com','2026-10-26T00:00:00Z','failed',50,0,8193,'evidence_too_large'),
        ('invalid','rule','project','sc-domain:example.com','2026-10-24T00:00:00Z','skipped_invalid_params',0,0,NULL,'invalid_params'),
        ('retarget','rule','project','sc-domain:example.org','2026-10-26T00:00:00Z','no_match',0,0,NULL,NULL);
    `);
    const queried = vi.fn(
      async (query: Prisma.Sql) =>
        (
          await sql.query(
            query.text,
            query.values.map((value) => (value instanceof Date ? value.toISOString() : value)),
          )
        ).rows,
    );
    const db = { $queryRaw: queried as unknown as Prisma.TransactionClient["$queryRaw"] };
    const result = await readAdminAlertEvaluations(new Date("2026-10-26T14:00:00Z"), db);
    expect(queried).toHaveBeenCalledTimes(4);
    expect(result).toMatchObject({
      aiWeight: { largestRule: "alr_a00000000000000000000000", maxBytes: 312, p95Bytes: 312 },
      capDay: 0,
      capWeek: 1,
      issues: [
        { outcome: "failed", errorCode: "evidence_too_large" },
        { outcome: "skipped_invalid_params", errorCode: "invalid_params" },
        { outcome: "fired", matchingItemCount: 5100, storedItemCount: 5000 },
      ],
      keywordWeight: { maxBytes: 14, p95Bytes: 14 },
      properties: [
        {
          propertyKey: "sc-domain:example.com",
          lastSuccess: "2026-10-22T00:00:00.000Z",
          stale: true,
        },
      ],
    });
    expect(result.outcomes).toContainEqual({ outcome: "no_match", dayCount: 1, weekCount: 1 });
    expect(result.outcomes).toContainEqual({
      outcome: "skipped_incomplete_data",
      dayCount: 0,
      weekCount: 0,
    });
  } finally {
    await sql.close();
  }
});
