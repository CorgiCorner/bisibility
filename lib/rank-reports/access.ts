import "server-only";

import { type Actor, AuthorizationError, authorize } from "@/lib/auth/authorize";
import type { Prisma, PrismaClient, Role } from "@/lib/generated/prisma/client";
import { RankReportSelectionError, RankReportSnapshotConflictError } from "./errors";
import type { RankReportRequest } from "./model";

export type RankReportContext = {
  actor: Actor;
  credentialId?: string;
  transport: "session" | "personal_token" | "project_key";
};
export type RankReportDatabase = Pick<PrismaClient, "$transaction">;

export function snapshotRankReportContext(context: RankReportContext): RankReportContext {
  return {
    actor: {
      id: context.actor.id,
      ...(context.actor.memberships
        ? {
            memberships: context.actor.memberships.map(({ projectId, role }) => ({
              projectId,
              role,
            })),
          }
        : {}),
      ...(context.actor.role !== undefined ? { role: context.actor.role } : {}),
    },
    ...(context.credentialId !== undefined ? { credentialId: context.credentialId } : {}),
    transport: context.transport,
  };
}

/** Context comes only from a verified server session/bearer adapter, never the request body. */
export async function authorizeRankReportProject(
  tx: Prisma.TransactionClient,
  context: RankReportContext,
  projectRef: string,
) {
  let actor = context.actor;
  if (context.transport === "project_key") {
    const project = await tx.project.findFirst({
      select: { id: true, publicId: true, domain: true },
      where: { publicId: projectRef },
    });
    if (!project) throw new RankReportSelectionError();
    authorize(actor, "read", { projectId: project.id, type: "keyword" });
    return { actor, project };
  }

  const [scope] = await tx.$queryRaw<
    Array<{
      id: string;
      publicId: string;
      domain: string | null;
      active: boolean;
      role: Role | null;
    }>
  >`
    SELECT project.id, project."publicId", project.domain,
      account.id IS NOT NULL AS active, membership.role::text AS role
    FROM projects project
    LEFT JOIN users account ON account.id = ${actor.id} AND account."deactivatedAt" IS NULL
    LEFT JOIN memberships membership ON membership."userId" = account.id
      AND membership."projectId" = project.id
    WHERE project."publicId" = ${projectRef}
  `;
  if (!scope) throw new RankReportSelectionError();
  if (!scope.active) throw new AuthorizationError("forbidden");
  const { id, publicId, domain, role } = scope;
  const project = { id, publicId, domain };
  actor = { ...actor, memberships: role ? [{ projectId: id, role }] : [] };
  authorize(actor, "read", { projectId: id, type: "keyword" });
  return { actor, project };
}

export async function authorizeRankReportScope(
  tx: Prisma.TransactionClient,
  context: RankReportContext,
  request: RankReportRequest,
  asOf: Date,
) {
  const {
    actor,
    project: { id, publicId },
  } = await authorizeRankReportProject(tx, context, request.projectId);
  const project = { id, publicId };
  const keywords = request.selectedIds.length
    ? await tx.keyword.findMany({
        select: { createdAt: true, id: true, publicId: true },
        where: { projectId: project.id, publicId: { in: request.selectedIds } },
      })
    : [];
  if (keywords.length !== request.selectedIds.length) throw new RankReportSelectionError();
  if (keywords.some((keyword) => keyword.createdAt > asOf))
    throw new RankReportSnapshotConflictError();
  return { actor, keywords, project };
}
