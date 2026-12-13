import "server-only";

import { prisma } from "@/lib/db/prisma";
import { dateKey } from "@/lib/search-insights/dates";
import { gscPropertyOption } from "./google-property-options";

export async function pendingGscContext(projectId: string) {
  const [project, rows] = await Promise.all([
    prisma.project?.findUnique?.({ select: { domain: true }, where: { id: projectId } }) ??
      Promise.resolve(null),
    prisma.searchInsightsPropertyRegistry?.findMany?.({
      select: { propertyKey: true },
      where: { projectId, status: "archived" },
    }) ?? Promise.resolve([]),
  ]);
  const archivedProperties = await Promise.all(
    rows.map(async (row) => {
      const partition = await prisma.searchAnalyticsSyncPartition.findFirst({
        orderBy: { date: "desc" },
        select: { date: true },
        where: { projectId, property: row.propertyKey, source: "gsc" },
      });
      const option = gscPropertyOption({ permissionLevel: "", siteUrl: row.propertyKey });
      return partition && option ? { ...option, lastSyncedDate: dateKey(partition.date) } : null;
    }),
  );
  return {
    archivedProperties: archivedProperties.filter((property) => property !== null),
    projectDomain: project?.domain ?? "",
  };
}
