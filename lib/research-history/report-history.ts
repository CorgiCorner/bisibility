import "server-only";

import { snapshotProvider } from "@/lib/backlinks/stored";
import { prisma } from "@/lib/db/prisma";
import { labsCountryLocationCodes } from "@/lib/serp/generated/labs-market-language-catalog";
import type { HistoryQuery, HistoryRow, ReportHistorySurface } from "./contract";
import { historyCostFromCents } from "./cost";
import { assembleHistoryPage, decodeHistoryCursor, historyTake, sliceHistoryIds } from "./page";
import { projectHistoryTimeZone } from "./pins";

const countryByLocation = new Map(
  Object.entries(labsCountryLocationCodes).map(([country, location]) => [location, country]),
);

type ReportRow = {
  id: string;
  fetchedAt: Date;
  target: string;
  meta: HistoryRow["meta"];
  cost: HistoryRow["cost"];
};

const unknownCost = { kind: "unknown" } as const;

export async function readReportHistory(
  projectId: string,
  surface: ReportHistorySurface,
  request: HistoryQuery,
) {
  const cursor = decodeHistoryCursor(request.cursor);
  const cursorTime = cursor && new Date(cursor.at);
  const query = request.query.trim();
  const where = {
    projectId,
    ...(query ? { target: { contains: query, mode: "insensitive" as const } } : {}),
  };
  const args = {
    orderBy: [{ fetchedAt: "desc" as const }, { id: "desc" as const }],
    take: historyTake(request.limit),
    where: {
      ...where,
      ...(cursor && cursorTime
        ? {
            OR: [
              { fetchedAt: { lt: cursorTime } },
              { fetchedAt: cursorTime, id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
  };
  const identity = { id: true, target: true, fetchedAt: true } as const;
  const domain = surface === "domain_overview";
  const [timeZone, total, records] = await Promise.all([
    projectHistoryTimeZone(projectId),
    domain
      ? prisma.domainOverviewSnapshot.count({ where })
      : prisma.backlinkSnapshot.count({ where }),
    domain
      ? prisma.domainOverviewSnapshot
          .findMany({
            ...args,
            select: {
              ...identity,
              languageCode: true,
              locationCode: true,
              provider: true,
              scope: true,
            },
          })
          .then((rows): ReportRow[] =>
            rows.map((row) => ({
              ...row,
              meta: {
                kind: "report",
                provider: row.provider,
                scope: row.scope,
                countryCode: countryByLocation.get(row.locationCode),
                languageCode: row.languageCode,
              },
              cost: unknownCost,
            })),
          )
      : prisma.backlinkSnapshot
          .findMany({
            ...args,
            select: {
              ...identity,
              costCents: true,
              includeSubdomains: true,
              targetScope: true,
              summary: true,
            },
          })
          .then((rows): ReportRow[] =>
            rows.map((row) => ({
              ...row,
              meta: {
                kind: "report",
                provider: snapshotProvider(row.summary),
                scope: row.targetScope,
                includeSubdomains: row.includeSubdomains,
              },
              cost: historyCostFromCents(row.costCents),
            })),
          ),
  ]);
  const page = sliceHistoryIds(
    records.map((row) => ({ ...row, at: row.fetchedAt })),
    request.limit,
  );
  return assembleHistoryPage({
    chips: [],
    nextCursor: page.nextCursor,
    pinnedCount: 0,
    rows: page.rows.map((row) => ({
      cost: row.cost,
      key: row.id,
      meta: row.meta,
      occurredAt: row.at.toISOString(),
      pinned: false,
      title: row.target,
    })),
    timeZone,
    total,
  });
}
