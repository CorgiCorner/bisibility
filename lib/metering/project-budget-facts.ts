import "server-only";
import type { Actor } from "@/lib/auth/authorize";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { AccessContext, Meter } from "@usagekit/core";
import { mapAdminQueries } from "./admin-batch";
import { readOwnConnectionBudgetSnapshot, readOwnConnectionBudgets } from "./own-budget-read";
import {
  readPlatformConnectionBudgetSnapshot,
  readPlatformConnectionBudgets,
} from "./platform-budget-read";
import { projectFundingStatuses } from "./project-budget-read";
import { readProjectBudgetStatuses } from "./project-budget-statuses";
import { readProjectBudgetSnapshot, withMeteringBudgetSnapshot } from "./read-snapshot";

// One transaction now carries every header read, so it gets the store's own read allowance.
const HEADER_SNAPSHOT_TIMEOUT_MS = 30_000;

type Connection = {
  id: string;
  publicId: string;
  provider: string;
  credentialSource: string;
};

export type ProjectBudgetFactsInput = {
  meter: Meter;
  access: AccessContext;
  actor: Actor;
  project: { id: string; ownerId: string };
  connections: readonly Connection[];
  /** Readers without billing access receive the blocking decision and project limits only. */
  restricted: boolean;
  to: string;
};

/**
 * The header is serial by design, so it hosts every read in one snapshot and pays for one
 * transaction. A full page keeps separate transactions because it reads four at a time.
 */
export function readProjectBudgetFacts(input: ProjectBudgetFactsInput, header: boolean) {
  return header
    ? withMeteringBudgetSnapshot((tx) => collect(input, tx), HEADER_SNAPSHOT_TIMEOUT_MS)
    : collect(input, null);
}

async function collect(input: ProjectBudgetFactsInput, tx: Prisma.TransactionClient | null) {
  const { meter, access, actor, project, connections } = input;
  const namespace = access.namespace;
  const statuses = tx
    ? await readProjectBudgetStatuses(meter, access, project, connections, 1)
    : await readProjectBudgetSnapshot(meter, access, project, connections, 4);
  const funding = await projectFundingStatuses(project.id, new Date(input.to), tx ?? undefined);
  if (input.restricted) return { statuses, funding, own: [], provenance: null, platform: [] };
  const own = await mapAdminQueries(
    connections,
    (connection) => {
      const read = {
        namespace,
        actorId: actor.id,
        projectId: project.id,
        connectionId: connection.id,
      };
      return tx ? readOwnConnectionBudgetSnapshot(tx, read) : readOwnConnectionBudgets(read);
    },
    tx ? 1 : 4,
  );
  const epochStarts = statuses
    .flatMap((result) => result.statuses)
    .filter(
      (status) => status.budget.scope.kind === "connection" || status.budget.scope.kind === "group",
    )
    .map((status) => status.epoch.startsAt)
    .sort();
  const provenance = epochStarts.length
    ? await meter.listOperations(access, {
        scope: { kind: "group", namespace, group: project.id },
        from: epochStarts[0],
        to: input.to,
        limit: 100,
      })
    : null;
  if (provenance && provenance.outcome !== "ok") throw new Error("Meter provenance unavailable");
  const platformRead = { namespace, actor, projectId: project.id, connections };
  const platform = tx
    ? await readPlatformConnectionBudgetSnapshot(tx, platformRead)
    : await readPlatformConnectionBudgets(platformRead);
  return { statuses, funding, own, provenance: provenance?.value ?? null, platform };
}
