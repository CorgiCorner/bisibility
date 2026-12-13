import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { parseGscProperty } from "@/lib/providers/analytics/gsc-property";

type PropertyStore = Pick<Prisma.TransactionClient, "searchInsightsPropertyRegistry">;

export function websitePropertyKey(value: string) {
  const property = parseGscProperty(value, true);
  return property && property.kind !== "platform" ? property.value : null;
}

export async function activeAiSearchAlertProperty(
  projectId: string,
  value: string,
  db: PropertyStore,
) {
  const propertyKey = websitePropertyKey(value);
  if (!propertyKey) return null;
  const property = await db.searchInsightsPropertyRegistry.findFirst({
    where: { projectId, propertyKey, status: "active" },
    select: { propertyKey: true },
  });
  return property?.propertyKey ?? null;
}

export async function listAiSearchAlertProperties(projectId: string) {
  const rows = await prisma.searchInsightsPropertyRegistry.findMany({
    where: { projectId, status: "active" },
    select: { propertyKey: true },
    orderBy: { propertyKey: "asc" },
  });
  return rows
    .map(({ propertyKey }) => propertyKey)
    .filter((key) => websitePropertyKey(key) === key);
}
