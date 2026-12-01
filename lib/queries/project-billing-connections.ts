import "server-only";

import { prisma } from "@/lib/db/prisma";
import { PROVIDER_CATALOG } from "@/lib/providers/catalog-metadata";
import { providerChainOrderBy } from "@/lib/rank-check/provider-chain-order";
import { requireReadableProject } from "./_auth";

/** Billing Sources only needs the identities of configured connections. */
export async function listProjectBillingConnections(projectRef: string) {
  const { project } = await requireReadableProject(projectRef);
  const rows = await prisma.providerConnection.findMany({
    where: { projectId: project.id },
    orderBy: [{ kind: "asc" }, { enabled: "desc" }, ...providerChainOrderBy()],
    select: { publicId: true, provider: true, credentialSource: true },
  });
  return rows.flatMap((row) => {
    const catalog = PROVIDER_CATALOG.find((provider) => provider.id === row.provider);
    if (!catalog) return [];
    return [
      {
        connectionId: row.publicId,
        providerId: catalog.id,
        label: catalog.label,
        credentialSource: row.credentialSource,
        billable: catalog.kind !== "analytics" && catalog.allocation.kind === "billable",
      },
    ];
  });
}
