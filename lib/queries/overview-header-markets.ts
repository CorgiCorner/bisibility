import "server-only";

import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { prisma } from "@/lib/db/prisma";
import { newMarketDestination } from "@/lib/markets/market-routes";
import { requireReadableProject } from "./_auth";

export async function loadOverviewHeaderMarkets(projectRef: string) {
  const { actor, project } = await requireReadableProject(projectRef);
  const markets = await prisma.projectMarket.findMany({
    orderBy: [{ location: { displayName: "asc" } }, { location: { languageLabel: "asc" } }],
    select: {
      locationId: true,
      location: { select: { displayName: true, languageLabel: true } },
    },
    where: { projectId: project.id, status: "active" },
  });
  const role = getProjectRole(actor, project.id);
  const canCreateMarket =
    project.writeMode === "active" && canProjectAction(role, "create", "project_market");
  return {
    options: markets.map((market) => ({
      label: market.location.displayName,
      secondary: market.location.languageLabel,
      value: market.locationId,
    })),
    addMarketHref: canCreateMarket ? newMarketDestination(project.publicId) : undefined,
  };
}
