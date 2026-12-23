import "server-only";

import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";

const DAY_MS = 86_400_000;
/** A monthly schedule still has a check to compare with; anything older says nothing about it. */
const BASELINE_REACH_DAYS = 35;

export type RankMovement = "up" | "down" | "entered" | "left";
export type RankMove = {
  countryCode: string;
  device: string;
  fromCheckedAt: Date;
  fromPosition: number | null;
  keyword: string;
  keywordPublicId: string;
  locationKey: string;
  locationName: string;
  movement: RankMovement;
  toCheckedAt: Date;
  toPosition: number | null;
};
export type RankMovers = {
  comparedCount: number;
  downCount: number;
  drops: RankMove[];
  gains: RankMove[];
  upCount: number;
};

type Row = Omit<RankMove, "movement"> & {
  comparedCount: number;
  downCount: number;
  improved: boolean | null;
  upCount: number;
};

/**
 * Compares the newest completed check of every active keyword with its newest completed check
 * from before the period. A missing position counts only when that check read every result down to
 * the depth where the other one ranked, so an unread result never looks like a lost position.
 */
export async function loadRankMovers(input: {
  device?: string;
  limit: number;
  locationKey?: string;
  now: Date;
  periodDays: number;
  projectId: string;
}): Promise<RankMovers> {
  const cutoff = new Date(input.now.getTime() - input.periodDays * DAY_MS);
  const reach = new Date(cutoff.getTime() - BASELINE_REACH_DAYS * DAY_MS);
  const check = (from: Date, to: Date, newest: "exclusive" | "inclusive") => Prisma.sql`
    SELECT rc.position, rc."checkedAt", COALESCE(rc."requestedDepth", 0) AS depth,
      COALESCE(o.completeness = 'complete', false) AS complete
    FROM "rank_checks" rc
    LEFT JOIN "observation_runs" o ON o."rankCheckId" = rc.id
    WHERE rc."keywordId" = k.id AND rc.status = 'completed'
      AND rc."checkedAt" ${newest === "exclusive" ? Prisma.sql`>` : Prisma.sql`>=`} ${from}
      AND rc."checkedAt" <= ${to}
    ORDER BY rc."checkedAt" DESC, rc.id DESC
    LIMIT 1`;
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    WITH compared AS (
      SELECT k."publicId", k.text, k.device::text AS device, l."canonicalKey", l."displayName",
        l."countryCode", b.position AS "from", b."checkedAt" AS "fromAt",
        n.position AS "to", n."checkedAt" AS "toAt",
        COALESCE(b.position, b.depth + 1) AS "fromRank", COALESCE(n.position, n.depth + 1) AS "toRank"
      FROM "keywords" k
      JOIN "locations" l ON l.id = k."locationId"
      JOIN LATERAL (${check(cutoff, input.now, "exclusive")}) n ON true
      JOIN LATERAL (${check(reach, cutoff, "inclusive")}) b ON true
      WHERE k."projectId" = ${input.projectId} AND k."archivedAt" IS NULL
        ${input.device ? Prisma.sql`AND k.device::text = ${input.device}` : Prisma.empty}
        ${input.locationKey ? Prisma.sql`AND l."canonicalKey" = ${input.locationKey}` : Prisma.empty}
        AND (n.position IS NOT NULL OR (n.complete AND COALESCE(b.position, 0) <= n.depth))
        AND (b.position IS NOT NULL OR (b.complete AND COALESCE(n.position, 0) <= b.depth))
    ), moves AS (
      SELECT *, "toRank" < "fromRank" AS improved,
        row_number() OVER (
          PARTITION BY "toRank" < "fromRank"
          ORDER BY abs("fromRank" - "toRank") DESC, LEAST("fromRank", "toRank"), text, "publicId"
        ) AS place
      FROM compared
      WHERE ("from" IS NOT NULL OR "to" IS NOT NULL) AND "fromRank" <> "toRank"
    ), totals AS (
      SELECT (SELECT count(*) FROM compared)::int AS "comparedCount",
        count(*) FILTER (WHERE improved)::int AS "upCount",
        count(*) FILTER (WHERE NOT improved)::int AS "downCount"
      FROM moves
    )
    SELECT totals.*, m.improved, m."publicId" AS "keywordPublicId", m.text AS keyword, m.device,
      m."canonicalKey" AS "locationKey", m."displayName" AS "locationName",
      m."countryCode" AS "countryCode", m."from" AS "fromPosition", m."fromAt" AS "fromCheckedAt",
      m."to" AS "toPosition", m."toAt" AS "toCheckedAt"
    FROM totals
    LEFT JOIN moves m ON m.place <= ${input.limit}
    ORDER BY m.improved, m.place
  `);
  const moves = rows.filter((row) => row.improved !== null);
  const list = (improved: boolean) => moves.filter((row) => row.improved === improved).map(move);
  return {
    comparedCount: rows[0]?.comparedCount ?? 0,
    downCount: rows[0]?.downCount ?? 0,
    drops: list(false),
    gains: list(true),
    upCount: rows[0]?.upCount ?? 0,
  };
}

function move(row: Row): RankMove {
  const { comparedCount: _compared, downCount: _down, improved, upCount: _up, ...values } = row;
  const movement: RankMovement =
    values.fromPosition === null
      ? "entered"
      : values.toPosition === null
        ? "left"
        : improved
          ? "up"
          : "down";
  return { ...values, movement };
}
