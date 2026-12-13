import { readFileSync } from "node:fs";
import type { Prisma } from "@/lib/generated/prisma/client";
import { GSC_GEN_AI_HISTORY_START } from "@/lib/search-insights/constants";
import { addDays, dateFromKey } from "@/lib/search-insights/dates";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { evaluateAiSearchMetricChangeAfterSync } from "./ai-search-evaluate";
import { AI_SEARCH_RULE_DEFAULTS, type AiSearchRuleParams } from "./ai-search-rule-params";

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  alertRule: { findMany: vi.fn() },
  alertEvaluationRun: { create: vi.fn() },
  searchAnalyticsSyncPartition: { findMany: vi.fn() },
  searchInsightsPropertyRegistry: { findFirst: vi.fn() },
  triggeredAlert: { createManyAndReturn: vi.fn(), findFirst: vi.fn() },
  triggeredAlertItem: { createMany: vi.fn() },
}));
const transaction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({
  prisma: { ...db, $transaction: transaction },
}));

const migration = readFileSync(
  "prisma/migrations/20261210234500_alert_event_subjects/migration.sql",
  "utf8",
);
const end = "2026-10-28";
const scope = {
  projectId: "project_1",
  property: "sc-domain:example.com",
  searchType: "web" as const,
};
const previous = addDays(end, -13);
const page = "https://example.com/guide";
const dates = Array.from({ length: 14 }, (_, i) => addDays(previous, i));
const priorDate = dates[0];
const laterDate = dates[7];
const ruleId = "rule_1";

function partition(day: string) {
  return {
    capHit: false,
    date: dateFromKey(day),
    dimensions: "page",
    fetchedAt: new Date("2026-11-02T18:00Z"),
  };
}

function mockPartitions(partitions: ReturnType<typeof partition>[]) {
  db.searchAnalyticsSyncPartition.findMany.mockImplementation(({ where }) =>
    partitions.filter((row) => where.capHit !== false || !row.capHit),
  );
}

let sql: PGlite;
let connection: Transaction;
beforeAll(async () => {
  sql = new PGlite();
  await sql.waitReady;
});
afterAll(async () => sql.close());

beforeEach(async () => {
  vi.resetAllMocks();
  transaction.mockImplementation((fn: (tx: typeof db) => Promise<unknown>) =>
    sql.transaction(async (tx) => {
      connection = tx;
      return fn(db);
    }),
  );
  await sql.exec(`
    DROP SCHEMA public CASCADE;
    CREATE SCHEMA public;
    CREATE TYPE "AlertConditionType" AS ENUM ('threshold');
    CREATE TYPE "AlertTargetType" AS ENUM ('all');
    CREATE TABLE "alert_rules" ("id" text PRIMARY KEY);
    CREATE TABLE "triggered_alerts" (
      "ruleId" text REFERENCES "alert_rules",
      "keywordId" text NOT NULL,
      "rankCheckId" text,
      "deliveryState" text NOT NULL,
      "payload" jsonb NOT NULL,
      "publicId" text UNIQUE,
      "id" text PRIMARY KEY,
      "createdAt" timestamp NOT NULL DEFAULT now(),
      UNIQUE ("ruleId", "keywordId", "rankCheckId")
    );
    CREATE TABLE "search_analytics_ai_page_daily" (
      "projectId" text, "property" text, "searchType" text, "date" date,
      "clicks" int, "impressions" int, "keyHash" text, "page" text
    );
    INSERT INTO "alert_rules" VALUES ('rule_1');
    INSERT INTO "triggered_alerts" ("ruleId", "keywordId", "rankCheckId", "deliveryState", payload, "publicId", id) VALUES ('rule_1', 'keyword_1', 'check_1', 'digest_pending',
      '{"headline":"queued keyword"}', 'keyword_alert', 'keyword_alert');
    ${migration}
  `);
  db.searchInsightsPropertyRegistry.findFirst.mockImplementation(({ where }) =>
    where.status === "active" &&
    where.propertyKey === scope.property &&
    where.projectId === scope.projectId
      ? { propertyKey: where.propertyKey }
      : null,
  );
  db.alertRule.findMany.mockImplementation(({ where }) =>
    where.targetKey === scope.property ? [{ id: ruleId, ...AI_SEARCH_RULE_DEFAULTS }] : [],
  );
  mockPartitions(dates.map(partition));
  db.$queryRaw.mockImplementation(
    async (statement: Prisma.Sql) =>
      (
        await connection.query(
          statement.text,
          statement.values.map((value) =>
            value instanceof Date ? value.toISOString().slice(0, 10) : value,
          ),
        )
      ).rows,
  );
  db.triggeredAlert.findFirst.mockImplementation(
    async ({ where }) =>
      (
        await connection.query(
          `SELECT id FROM "triggered_alerts"
       WHERE "ruleId" = $1 AND "subjectKind" = $2 AND "subjectKey" = $3 AND "subjectScope" = $4
         AND "occurrenceKey" = $5`,
          [
            where.ruleId,
            where.subjectKind,
            where.subjectKey,
            where.subjectScope,
            where.occurrenceKey,
          ],
        )
      ).rows[0] ?? null,
  );
  db.triggeredAlert.createManyAndReturn.mockImplementation(
    async ({ data: event, skipDuplicates }) =>
      (
        await connection.query(
          `INSERT INTO "triggered_alerts"
        ("ruleId", "keywordId", "rankCheckId", "subjectKind", "subjectKey", "subjectScope",
         "occurrenceKey", "publicId", id, "deliveryState", "payload", "evidenceMetric", "evidenceDirection")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11, $12)
      ${skipDuplicates ? "ON CONFLICT DO NOTHING" : ""} RETURNING id`,
          [
            event.ruleId,
            event.keywordId,
            event.rankCheckId,
            event.subjectKind,
            event.subjectKey,
            event.subjectScope,
            event.occurrenceKey,
            event.publicId,
            event.deliveryState,
            event.payload,
            event.evidenceMetric,
            event.evidenceDirection,
          ],
        )
      ).rows,
  );
  db.triggeredAlertItem.createMany.mockImplementation(async ({ data }) =>
    connection.query(
      `INSERT INTO "triggered_alert_items"
        SELECT ("triggeredAlertId" || '-' || position), x.*
        FROM jsonb_to_recordset($1::text::jsonb) AS x(
          "triggeredAlertId" text, "ruleId" text, "subjectScope" text, "itemKey" text, "itemKeyHash" text,
          position int, "earlierValue" float8, "laterValue" float8, "earlierVolume" float8, "changeRatio" float8
        )`,
      [JSON.stringify(data)],
    ),
  );
  await sql.query(
    `
    INSERT INTO "search_analytics_ai_page_daily" VALUES
      ('project_1', 'sc-domain:example.com', 'web', $1, 200, 200, 'guide', $2),
      ('project_1', 'sc-domain:example.com', 'discover', $1, 200, 200, 'guide', $2),
      ('project_1', 'sc-domain:example.com', 'web', $3, 500, 500, 'other', 'https://example.com/new')
  `,
    [priorDate, page, laterDate],
  );
});

function evaluate(
  overrides: Partial<Parameters<typeof evaluateAiSearchMetricChangeAfterSync>[0]> = {},
) {
  return evaluateAiSearchMetricChangeAfterSync({ ...scope, end, ...overrides });
}

function setRule(params: Partial<AiSearchRuleParams>) {
  db.alertRule.findMany.mockResolvedValue([{ id: ruleId, ...AI_SEARCH_RULE_DEFAULTS, ...params }]);
}

async function insertMetrics(day: string, clicks: number, impressions: number, url = page) {
  await sql.query(
    'INSERT INTO "search_analytics_ai_page_daily" VALUES ($1, $2, $3, $4, $5, $6, $7, $7)',
    [scope.projectId, scope.property, scope.searchType, day, clicks, impressions, url],
  );
}

it.each([
  [200, 151, false],
  [200, 150, true],
  [199, 0, false],
  [200, 0, true],
])("evaluates the click boundaries for %i to %i", async (before, after, matches) => {
  await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
  await insertMetrics(priorDate, before, before);
  await insertMetrics(laterDate, after, after);
  await evaluate();
  expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledTimes(matches ? 1 : 0);
  expect(db.alertEvaluationRun.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ outcome: matches ? "fired" : "no_match" }),
  });
});

it.each([
  ["ctr", "rise", 200, 30, [20, 200], [13, 100], [0.1, 0.13]],
  ["ctr", "rise", 201, 30, [20, 200], [13, 100], null],
  ["ctr", "rise", 0, 31, [20, 200], [13, 100], null],
  ["ctr", "drop", 0, 100, [20, 200], [0, 0], null],
  ["ctr", "drop", 0, 100, [20, 200], [0, 120], [0.1, 0]],
  ["ctr", "rise", 0, 1, [0, 200], [13, 100], null],
  ["ctr", "rise", 0, 1, [0, 0], [13, 100], null],
  ["ctr", "drop", 0, 100, [20, 0], [13, 100], null],
  ["impressions", "drop", 200, 100, [0, 200], [0, 0], [200, 0]],
  ["impressions", "rise", 20, 1000, [0, 20], [0, 220], [20, 220]],
  ["clicks", "rise", 0, 1, [0, 20], [100, 220], null],
] as const)(
  "reads %s %s at floor %i / threshold %i (%j to %j)",
  async (metric, direction, minVolume, changePct, before, after, values) => {
    setRule({ metric, direction, minVolume, changePct });
    await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
    await insertMetrics(priorDate, before[0], before[1]);
    await insertMetrics(laterDate, after[0], after[1]);
    await evaluate();
    if (!values) {
      expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
      return;
    }
    expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          payload: expect.objectContaining({ metric, direction, thresholdPct: changePct }),
        }),
      }),
    );
    expect(db.triggeredAlertItem.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          itemKey: page,
          earlierValue: values[0],
          laterValue: values[1],
          earlierVolume: before[1],
          changeRatio: (values[1] - values[0]) / values[0],
        }),
      ],
    });
  },
);

it("requires both complete 28-day periods and evaluates the adjacent windows", async () => {
  setRule({ windowDays: 28, metric: "impressions", direction: "rise" });
  const start = addDays(end, -55);
  const days = Array.from({ length: 56 }, (_, index) => addDays(start, index));
  await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
  await insertMetrics(start, 0, 200);
  await insertMetrics(addDays(start, 28), 0, 250);
  mockPartitions(days.slice(1).map(partition));
  await evaluate();
  expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();

  mockPartitions(days.map(partition));
  await evaluate();
  expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        payload: expect.objectContaining({
          windowDays: 28,
          previous: { start, end: addDays(start, 27) },
          current: { start: addDays(start, 28), end },
        }),
      }),
    }),
  );
});

it.each([priorDate, laterDate])("skips a missing day %s", async (day) => {
  mockPartitions(dates.filter((date) => date !== day).map(partition));
  await evaluate();
  expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
  expect(db.alertEvaluationRun.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ outcome: "skipped_incomplete_data" }),
  });
});

it.each([priorDate, laterDate])("skips a capped final day %s", async (day) => {
  mockPartitions(dates.map((date) => ({ ...partition(date), capHit: day === date })));
  await evaluate();
  expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
});

it.each([priorDate, laterDate])(
  "skips an early-finalized day awaiting settlement %s",
  async (day) => {
    mockPartitions(
      dates.map((date) => ({
        ...partition(date),
        fetchedAt:
          date === day ? new Date(`${addDays(date, 2)}T18:00Z`) : partition(date).fetchedAt,
      })),
    );
    await evaluate();
    expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
  },
);

it("uses the settled refetch when the provider cutoff is two days back", async () => {
  const fetchedAt = new Date(`${addDays(end, 3)}T18:00Z`);
  mockPartitions([...dates, addDays(end, 1)].map((date) => ({ ...partition(date), fetchedAt })));
  await evaluate({ end: addDays(end, 1) });
  expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ occurrenceKey: end }) }),
  );
});

it("skips when the only complete span is more than seven days old", async () => {
  await evaluate({ end: addDays(end, 8) });
  expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
});

it("does not evaluate a 14-day span that would start before AI Search history", async () => {
  const unavailableDay = addDays(GSC_GEN_AI_HISTORY_START, -1);
  const cutoff = addDays(unavailableDay, 13);
  mockPartitions(
    Array.from({ length: 14 }, (_, index) => partition(addDays(unavailableDay, index))),
  );
  await sql.query(
    'INSERT INTO "search_analytics_ai_page_daily" VALUES ($1, $2, $3, $4, 200, 200, $5, $6)',
    [scope.projectId, scope.property, scope.searchType, unavailableDay, "guide", page],
  );

  await evaluate({ end: cutoff });

  expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
});

it("uses the inclusive seven-day boundary", async () => {
  await evaluate({ end: addDays(end, 7) });
  expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ occurrenceKey: end }) }),
  );
});

it("selects successive settled ends and does not repeat the preceding event", async () => {
  const next = addDays(end, 1);
  const following = addDays(end, 2);
  await sql.query(
    'INSERT INTO "search_analytics_ai_page_daily" VALUES ($1, $2, $3, $4, 200, 200, $5, $6)',
    [scope.projectId, scope.property, scope.searchType, addDays(priorDate, 1), "guide", page],
  );
  mockPartitions([
    ...dates.map(partition),
    {
      ...partition(next),
      fetchedAt: new Date(`${addDays(next, 2)}T18:00Z`),
    },
  ]);
  await evaluate({ end: next });
  await evaluate({ end: next });
  mockPartitions([
    ...dates.map(partition),
    partition(next),
    {
      ...partition(following),
      fetchedAt: new Date(`${addDays(following, 2)}T18:00Z`),
    },
  ]);
  await evaluate({ end: following });
  const result = await sql.query(
    `SELECT "occurrenceKey", jsonb_agg(jsonb_build_object(
      'page', item."itemKey", 'earlier', item."earlierValue", 'later', item."laterValue")
      ORDER BY item.position) AS pages
    FROM triggered_alerts event JOIN triggered_alert_items item ON item."triggeredAlertId" = event.id
    GROUP BY "occurrenceKey" ORDER BY "occurrenceKey"`,
  );
  expect(result.rows).toEqual([
    { occurrenceKey: end, pages: [{ earlier: 400, later: 0, page }] },
    { occurrenceKey: next, pages: [{ earlier: 500, later: 0, page: "https://example.com/new" }] },
  ]);
});

it("re-alerts a sustained drop on day 8 and lets a newly qualifying page through on day 3", async () => {
  await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
  const laterPage = "https://example.com/later";
  const covered = Array.from({ length: 23 }, (_, offset) => addDays(previous, offset));
  for (const [offset, day] of covered.entries()) {
    await insertMetrics(day, Math.round(1000 * 0.9 ** offset), 2000);
  }
  await insertMetrics(addDays(end, -5), 200, 400, laterPage);
  mockPartitions(
    covered.map((date) => ({
      ...partition(date),
      fetchedAt: new Date(`${addDays(date, 4)}T18:00Z`),
    })),
  );
  for (let day = 0; day < 10; day++) await evaluate({ end: addDays(end, day) });
  const result = await sql.query<{ occurrenceKey: string; pages: string[] }>(
    `SELECT "occurrenceKey", array_agg(item."itemKey" ORDER BY item.position) AS pages
     FROM triggered_alerts event JOIN triggered_alert_items item ON item."triggeredAlertId" = event.id
     GROUP BY "occurrenceKey" ORDER BY "occurrenceKey"`,
  );
  expect(result.rows.map(({ occurrenceKey, pages }) => [occurrenceKey, pages])).toEqual([
    [end, [page]],
    [addDays(end, 2), [laterPage]],
    [addDays(end, 7), [page]],
  ]);
});

it("stores 5000 ranked items, counts all matches and only lets omitted items through cooldown", async () => {
  setRule({ changePct: 1, minVolume: 0 });
  await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
  await sql.query(
    `INSERT INTO "search_analytics_ai_page_daily"
    SELECT 'project_1', 'sc-domain:example.com', 'web', $1,
      n, n, n::text, 'https://example.com/' || n
    FROM generate_series(1, 5005) AS n`,
    [addDays(priorDate, 1)],
  );
  await evaluate();
  expect(await db.$queryRaw.mock.results[0]?.value).toHaveLength(5000);
  expect(db.triggeredAlertItem.createMany.mock.calls.flatMap(([input]) => input.data)).toHaveLength(
    5000,
  );
  const result = await sql.query<{ payload: unknown; bytes: number }>(`
    SELECT event.payload, count(*)::int AS items,
      min(CASE WHEN item.position = 1 THEN item."itemKey" END) AS first,
      min(CASE WHEN item.position = 5000 THEN item."itemKey" END) AS last,
      octet_length(event.payload::text) AS bytes
    FROM triggered_alerts event JOIN triggered_alert_items item ON item."triggeredAlertId" = event.id
    WHERE "subjectKind" = 'search_property' GROUP BY event.id
  `);
  expect(result.rows).toEqual([
    expect.objectContaining({
      items: 5000,
      first: "https://example.com/5005",
      last: "https://example.com/6",
    }),
  ]);
  expect(result.rows[0]?.payload).toMatchObject({
    capHit: true,
    matchingItemCount: 5005,
    storedItemCount: 5000,
  });
  expect(result.rows[0]?.payload).not.toHaveProperty("pages");
  expect(db.alertEvaluationRun.create).toHaveBeenLastCalledWith({
    data: expect.objectContaining({
      evidenceBytes: result.rows[0]?.bytes,
      matchingItemCount: 5005,
      storedItemCount: 5000,
      outcome: "fired",
    }),
  });

  // Cooldown must not rely on reconstructing the evidence JSON.
  await sql.exec(
    `UPDATE triggered_alerts SET payload = '{}' WHERE "subjectKind" = 'search_property'`,
  );
  const next = addDays(end, 1);
  mockPartitions([...dates, next].map(partition));
  await evaluate({ end: next });
  expect(db.triggeredAlertItem.createMany).toHaveBeenLastCalledWith({
    data: [5, 4, 3, 2, 1].map((n, i) =>
      expect.objectContaining({
        earlierValue: n,
        laterValue: 0,
        itemKey: `https://example.com/${n}`,
        position: i + 1,
      }),
    ),
  });
}, 30_000);

it.each([
  [
    "clicks",
    "drop",
    [
      [200, 300, 30, 300],
      [400, 500, 300, 500],
      [200, 400, 100, 400],
    ],
  ],
  [
    "clicks",
    "rise",
    [
      [100, 400, 270, 400],
      [400, 600, 500, 600],
      [200, 400, 300, 400],
    ],
  ],
  [
    "impressions",
    "drop",
    [
      [1, 200, 1, 30],
      [40, 400, 35, 300],
      [50, 200, 45, 100],
    ],
  ],
  [
    "impressions",
    "rise",
    [
      [1, 100, 1, 270],
      [40, 400, 35, 500],
      [50, 200, 45, 300],
    ],
  ],
  [
    "ctr",
    "drop",
    [
      [50, 100, 10, 100],
      [800, 2000, 400, 2000],
      [400, 1000, 200, 1000],
    ],
  ],
  [
    "ctr",
    "rise",
    [
      [10, 100, 50, 100],
      [400, 2000, 800, 2000],
      [200, 1000, 400, 1000],
    ],
  ],
] as const)(
  "ranks %s %s by absolute change, earlier volume, then URL",
  async (metric, direction, values) => {
    setRule({ changePct: 1, direction, metric, minVolume: 0 });
    await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
    const pages = ["severe", "volume", "z-tie", "a-tie"].map((key) => `https://example.com/${key}`);
    const ordered = [...values, values[2]];
    for (const [
      index,
      [earlyClicks, earlyImpressions, lateClicks, lateImpressions],
    ] of ordered.entries()) {
      await insertMetrics(priorDate, earlyClicks, earlyImpressions, pages[index]);
      await insertMetrics(laterDate, lateClicks, lateImpressions, pages[index]);
    }
    await evaluate();
    const items = db.triggeredAlertItem.createMany.mock.calls[0]?.[0].data;
    expect(items.map((row: { itemKey: string }) => row.itemKey)).toEqual([
      pages[0],
      pages[1],
      pages[3],
      pages[2],
    ]);
  },
);

it.each([
  ["drop", "impressions", false],
  ["rise", "clicks", false],
  ["drop", "clicks", true],
] as const)(
  "cooldown for clicks drop only applies to the same metric and direction (%s %s)",
  async (direction, metric, suppressed) => {
    await evaluate();
    const next = addDays(end, 1);
    setRule({ changePct: 1, direction, metric, minVolume: 0 });
    await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
    await insertMetrics(addDays(priorDate, 1), 200, 200);
    await insertMetrics(addDays(laterDate, 1), direction === "rise" ? 300 : 100, 100);
    mockPartitions([...dates, next].map(partition));
    await evaluate({ end: next });
    expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledTimes(suppressed ? 1 : 2);
    expect(db.alertEvaluationRun.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ outcome: suppressed ? "skipped_cooldown_only" : "fired" }),
    });
  },
);

it("does not suppress an impressions rise after the rule previously measured a clicks drop", async () => {
  await evaluate();
  const next = addDays(end, 1);
  setRule({ changePct: 1, direction: "rise", metric: "impressions", minVolume: 0 });
  await insertMetrics(addDays(priorDate, 1), 200, 200);
  await insertMetrics(addDays(laterDate, 1), 100, 300);
  mockPartitions([...dates, next].map(partition));
  await evaluate({ end: next });
  expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledTimes(2);
});

it("uses the current cooldown window even when the previous event used a shorter one", async () => {
  await evaluate();
  const next = addDays(end, 8);
  setRule({ windowDays: 28 });
  const start = addDays(next, -55);
  const fetchedAt = new Date(`${addDays(next, 4)}T18:00Z`);
  mockPartitions(
    Array.from({ length: 56 }, (_, i) => ({ ...partition(addDays(start, i)), fetchedAt })),
  );
  await sql.exec('DELETE FROM "search_analytics_ai_page_daily"');
  await insertMetrics(start, 200, 200);
  await evaluate({ end: next });
  expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledOnce();
});

it("warns once with the public rule ID and skips malformed stored params", async () => {
  const logged = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const publicId = "alr_abcdefghijklmnopqrstuvwx";
  db.alertRule.findMany.mockResolvedValue([
    { id: ruleId, publicId, ...AI_SEARCH_RULE_DEFAULTS, windowDays: 14 },
  ]);
  try {
    await evaluate();
    expect(logged).toHaveBeenCalledExactlyOnceWith(expect.any(String), { ruleId: publicId });
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
    expect(db.alertEvaluationRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        outcome: "skipped_invalid_params",
        errorCode: "invalid_params",
      }),
    });
  } finally {
    logged.mockRestore();
  }
});

it("skips archived and creator profile properties", async () => {
  db.searchInsightsPropertyRegistry.findFirst.mockImplementation(({ where }) =>
    where.status === "active" ? null : { propertyKey: where.propertyKey },
  );
  await evaluate();
  expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();

  db.searchInsightsPropertyRegistry.findFirst
    .mockClear()
    .mockImplementation(({ where }) => ({ propertyKey: where.propertyKey }));
  db.alertRule.findMany.mockResolvedValue([{ id: ruleId, ...AI_SEARCH_RULE_DEFAULTS }]);
  await evaluate({ property: "sc-creator-profile:example.com/channel/CreatorId" });
  expect(db.searchInsightsPropertyRegistry.findFirst).not.toHaveBeenCalled();
});

it("binds the query to the synced project, property and surface", async () => {
  await evaluate();
  expect(db.searchAnalyticsSyncPartition.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        ...scope,
        capHit: false,
        dataState: "final",
        date: { gte: dateFromKey(addDays(previous, -7)), lte: dateFromKey(end) },
        dimensions: "page",
        source: "gsc_ai",
      },
    }),
  );
  expect(db.alertRule.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        conditionType: "ai_search_metric_change",
        enabled: true,
        projectId: scope.projectId,
        targetKey: scope.property,
        targetType: "search_property",
      },
    }),
  );
});

it("stores an absent page as zero, deduplicates competing inserts and preserves the prior queue", async () => {
  await Promise.all([evaluate(), evaluate(), evaluate({ searchType: "discover" })]);
  await evaluate();
  const result = await sql.query(`
    SELECT "keywordId", "rankCheckId", "subjectKind", "subjectKey", "subjectScope",
      "occurrenceKey", "deliveryState", "payload"
    FROM triggered_alerts ORDER BY "subjectScope" NULLS LAST
  `);
  const evidence = {
    condition: "ai_search_metric_change",
    current: { end, start: addDays(end, -6) },
    direction: "drop",
    metric: "clicks",
    capHit: false,
    thresholdPct: 25,
    windowDays: 7,
    previous: { end: addDays(end, -7), start: previous },
    matchingItemCount: 1,
    storedItemCount: 1,
    version: 3,
  };
  const propertyEvent = {
    keywordId: null,
    rankCheckId: null,
    subjectKind: "search_property",
    subjectKey: scope.property,
    occurrenceKey: end,
    deliveryState: "digest_pending",
    payload: evidence,
  };
  expect(result.rows).toEqual([
    { ...propertyEvent, subjectScope: "discover" },
    { ...propertyEvent, subjectScope: "web" },
    {
      keywordId: "keyword_1",
      rankCheckId: "check_1",
      subjectKind: "keyword",
      subjectKey: null,
      subjectScope: null,
      occurrenceKey: null,
      deliveryState: "digest_pending",
      payload: { headline: "queued keyword" },
    },
  ]);
  await expect(
    sql.exec(`
    INSERT INTO triggered_alerts
      ("ruleId", "subjectKind", "subjectKey", "subjectScope", "occurrenceKey", "publicId", id,
       "deliveryState", "payload")
    VALUES ('rule_1', 'search_property', 'sc-domain:example.com', 'web', '${end}',
      'raw_duplicate', 'raw_duplicate', 'digest_pending', '{}')
  `),
  ).rejects.toMatchObject({ code: "23505", constraint: "triggered_alerts_subject_occurrence_key" });
});

it("does not fail the sync when alert evaluation fails", async () => {
  db.$queryRaw.mockRejectedValueOnce(new Error("alert database unavailable"));
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await expect(evaluate()).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledOnce();
    await evaluate({ end: addDays(end, 1) });
    expect(db.triggeredAlert.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ occurrenceKey: end }) }),
    );
  } finally {
    logged.mockRestore();
  }
});

it.each(["P2034", "40001"])(
  "ignores a rejected transaction with conflict code %s",
  async (code) => {
    transaction.mockRejectedValueOnce(Object.assign(new Error("serialization failure"), { code }));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(evaluate()).resolves.toBeUndefined();
      expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: "RepeatableRead",
        timeout: 15_000,
      });
      expect(logged).not.toHaveBeenCalled();
    } finally {
      logged.mockRestore();
    }
  },
);

it("logs a rejected transaction with an unrelated error code", async () => {
  const error = Object.assign(new Error("alert database unavailable"), { code: "P1001" });
  transaction.mockRejectedValueOnce(error);
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await expect(evaluate()).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      "[alerts] AI Search metric change evaluation failed",
      { code: "P1001" },
    );
  } finally {
    logged.mockRestore();
  }
});

it("refuses oversized evidence before any event or item write", async () => {
  const read = db.$queryRaw.getMockImplementation();
  db.$queryRaw.mockImplementation((query: Prisma.Sql) =>
    query.text.includes("octet_length") ? [{ bytes: 8193 }] : read?.(query),
  );
  await evaluate();
  expect(db.triggeredAlert.createManyAndReturn).not.toHaveBeenCalled();
  expect(db.triggeredAlertItem.createMany).not.toHaveBeenCalled();
  expect(db.alertEvaluationRun.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      outcome: "failed",
      errorCode: "evidence_too_large",
      evidenceBytes: 8193,
    }),
  });
});

it("leaves the event and items committed if writing its run fails", async () => {
  db.alertEvaluationRun.create.mockRejectedValueOnce(new Error("monitoring write rejected"));
  const logged = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    await evaluate();
    expect(logged).toHaveBeenCalledOnce();
    expect((await sql.query("SELECT position FROM triggered_alert_items")).rows).toEqual([
      { position: 1 },
    ]);
  } finally {
    logged.mockRestore();
  }
});

it("rolls back the event when its items fail and records only the safe failure code", async () => {
  db.triggeredAlertItem.createMany.mockRejectedValueOnce(new Error("https://example.com/private"));
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await evaluate();
    expect((await sql.query("SELECT id FROM triggered_alerts")).rows).toEqual([
      { id: "keyword_alert" },
    ]);
    expect(db.alertEvaluationRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ outcome: "failed", errorCode: "evaluation_failed" }),
    });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("example.com");
  } finally {
    logged.mockRestore();
  }
});
