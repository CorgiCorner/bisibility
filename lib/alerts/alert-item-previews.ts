import "server-only";

import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { AI_SEARCH_ALERT_PREVIEW_PAGES, type AiSearchAlertPage } from "./ai-search-evidence";
import { SEARCH_PROPERTY_ALERT_SUBJECT } from "./alert-subject";

export async function loadAlertItemPreviews(
  alerts: readonly { id: string; subjectKind: string }[],
  db: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma,
) {
  const ids = alerts
    .filter(({ subjectKind }) => subjectKind === SEARCH_PROPERTY_ALERT_SUBJECT)
    .map(({ id }) => id);
  const previews = new Map<string, AiSearchAlertPage[]>();
  if (!ids.length) return previews;
  // Each lateral lookup stops at eight via the (triggeredAlertId, position) index.
  const rows = await db.$queryRaw<(AiSearchAlertPage & { alertId: string })[]>(Prisma.sql`
    SELECT event.id AS "alertId", item."itemKey" AS page,
      item."earlierValue" AS earlier, item."laterValue" AS later
    FROM unnest(ARRAY[${Prisma.join(ids)}]::text[]) AS event(id)
    CROSS JOIN LATERAL (
      SELECT "itemKey", "earlierValue", "laterValue", position
      FROM "triggered_alert_items"
      WHERE "triggeredAlertId" = event.id
      ORDER BY position
      LIMIT ${AI_SEARCH_ALERT_PREVIEW_PAGES}
    ) AS item
    ORDER BY event.id, item.position
  `);
  for (const { alertId, ...page } of rows) {
    const list = previews.get(alertId);
    if (list) list.push(page);
    else previews.set(alertId, [page]);
  }
  return previews;
}
