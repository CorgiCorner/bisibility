import { prepareResourceCapacity } from "@/lib/capacity/capacity-extension";
import "server-only";

import {
  parseActionInput,
  requireProjectScope,
  revalidateAlertViews,
  revalidateCompetitorViews,
} from "@/lib/actions/_shared";
import { brandNameIdentityConflict } from "@/lib/ai-tracking/brand-name-schema";
import { ANY_TRACKED_COMPETITOR } from "@/lib/alerts/schema";
import { type AuditClient, writeAudit } from "@/lib/auth/audit";
import type { Actor } from "@/lib/auth/authorize";
import {
  addManagedCompetitorSchema,
  normalizeCompetitorDomain,
  removeManagedCompetitorSchema,
  renameManagedCompetitorSchema,
} from "@/lib/competitors/types";
import { prisma } from "@/lib/db/prisma";
import { isPublicIdOfType, makePublicId } from "@/lib/db/public-id";
import { normalizeDomain } from "@/lib/domains/normalize";
import { Prisma } from "@/lib/generated/prisma/client";
import { trackedProjectDomain } from "@/lib/schemas/project";

type CompetitorRecord = {
  aliases?: string[];
  domain: string;
  excludedNames?: string[];
  id: string;
  label: string | null;
  publicId: string | null;
  source?: "manual" | "suggested";
};

const competitorRecordSelect = {
  aliases: true,
  domain: true,
  excludedNames: true,
  id: true,
  label: true,
  publicId: true,
  source: true,
} as const;

function safeCompetitor(competitor: CompetitorRecord) {
  return {
    aliases: competitor.aliases ?? [],
    domain: competitor.domain,
    excludedNames: competitor.excludedNames ?? [],
    id: requiredPublicId(competitor.publicId),
    label: competitor.label,
    source: competitor.source ?? "manual",
  };
}

function requiredPublicId(value: string | null) {
  if (!value || !isPublicIdOfType(value, "cmp")) {
    throw new Error("Competitor public ID is not available.");
  }
  return value;
}

async function competitorProjectScope(
  actor: Actor,
  action: "create" | "delete" | "update",
  projectId: string,
) {
  const project = await requireProjectScope(actor, action, projectId, { type: "competitor" });
  return { actor, project };
}

async function lockProjectForSetup(client: Pick<typeof prisma, "$queryRaw">, projectId: string) {
  await client.$queryRaw(
    Prisma.sql`SELECT "id" FROM "projects" WHERE "id" = ${projectId} FOR UPDATE`,
  );
}

async function recordConfirmedSetupOutcome(
  client: Pick<typeof prisma, "project"> & AuditClient,
  project: { id: string; publicId: string },
  actorId: string | null,
) {
  await client.project.updateMany({
    data: { competitorSetupDecidedAt: new Date(), competitorSetupOutcome: "confirmed" },
    where: {
      id: project.id,
      OR: [{ competitorSetupOutcome: null }, { NOT: { competitorSetupOutcome: "confirmed" } }],
    },
  });
  await writeAudit(
    {
      action: "competitor.setup.confirm",
      actorId,
      after: { outcome: "confirmed" },
      projectId: project.id,
      targetId: project.publicId,
      targetType: "project",
    },
    client,
  );
}

export async function addManagedCompetitorFor(
  input: unknown,
  context: { actor: Actor; auditActorId: string | null },
  onCommitted?: () => void,
) {
  const data = parseActionInput(addManagedCompetitorSchema, input);
  const { project } = await competitorProjectScope(context.actor, "create", data.projectId);
  const ownDomain = normalizeCompetitorDomain(trackedProjectDomain(project.domain) ?? "");
  if (ownDomain && data.domain === ownDomain) {
    throw new Error("Cannot add the project's own domain as a competitor.");
  }
  const result = await prisma.$transaction(async (tx) => {
    const capacity = await prepareResourceCapacity(tx, {
      projectId: project.id,
      dimensions: ["competitorsPerProject"],
    });
    await lockProjectForSetup(tx, project.id);
    const existing = await tx.competitor.findUnique({
      select: { domain: true, id: true, label: true, publicId: true },
      where: { projectId_domain: { domain: data.domain, projectId: project.id } },
    });
    if (existing) {
      throw new Error("This competitor is already managed.");
    }

    const competitor = await tx.competitor.create({
      data: {
        domain: data.domain,
        label: data.label ?? null,
        projectId: project.id,
        publicId: makePublicId("cmp"),
      },
      select: competitorRecordSelect,
    });
    await writeAudit(
      {
        action: "competitor.add",
        actorId: context.auditActorId,
        after: safeCompetitor(competitor),
        projectId: project.id,
        targetId: requiredPublicId(competitor.publicId),
        targetType: "competitor",
      },
      tx,
    );
    await capacity.check();
    await recordConfirmedSetupOutcome(tx, project, context.auditActorId);
    return safeCompetitor(competitor);
  });
  onCommitted?.();
  revalidateCompetitorViews();

  return result;
}

export async function renameManagedCompetitorFor(
  input: unknown,
  context: { actor: Actor; auditActorId: string | null },
  onCommitted?: () => void,
) {
  const data = parseActionInput(renameManagedCompetitorSchema, input);
  const { project } = await competitorProjectScope(context.actor, "update", data.projectId);
  if (!isPublicIdOfType(data.competitorId, "cmp")) {
    throw new Error("Competitor not found.");
  }
  const { after, before } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "competitors" WHERE "projectId" = ${project.id} AND "publicId" = ${data.competitorId} FOR UPDATE`,
    );
    const existing = await tx.competitor.findFirst({
      select: competitorRecordSelect,
      where: { projectId: project.id, publicId: data.competitorId },
    });
    if (!existing) {
      throw new Error("Competitor not found.");
    }
    const conflict = brandNameIdentityConflict(existing.excludedNames ?? [], {
      domain: existing.domain,
      label: data.label,
    });
    if (conflict) {
      throw new Error(conflict);
    }
    const updated = await tx.competitor.update({
      data: { label: data.label },
      select: competitorRecordSelect,
      where: { id: existing.id },
    });
    const nextSnapshot = safeCompetitor(updated);
    const prevSnapshot = safeCompetitor(existing);
    await writeAudit(
      {
        action: "competitor.rename",
        actorId: context.auditActorId,
        after: nextSnapshot,
        before: prevSnapshot,
        projectId: project.id,
        targetId: requiredPublicId(updated.publicId),
        targetType: "competitor",
      },
      tx,
    );
    return { after: nextSnapshot, before: prevSnapshot };
  });

  void before;
  onCommitted?.();
  revalidateCompetitorViews();

  return after;
}

export async function removeManagedCompetitorFor(
  input: unknown,
  context: { actor: Actor; auditActorId: string | null },
  onCommitted?: () => void,
) {
  const data = parseActionInput(removeManagedCompetitorSchema, input);
  const { project } = await competitorProjectScope(context.actor, "delete", data.projectId);
  if (!isPublicIdOfType(data.competitorId, "cmp")) {
    throw new Error("Competitor not found.");
  }

  const disabledAlertCount = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "competitors" WHERE "projectId" = ${project.id} AND "publicId" = ${data.competitorId} FOR UPDATE`,
    );
    const before = await tx.competitor.findFirst({
      select: competitorRecordSelect,
      where: { projectId: project.id, publicId: data.competitorId },
    });
    if (!before) {
      throw new Error("Competitor not found.");
    }
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "alert_rules" WHERE "projectId" = ${project.id} AND "conditionType" = 'competitor_overtake' FOR UPDATE`,
    );
    const rules = await tx.alertRule.findMany({
      select: { competitorDomain: true, id: true, publicId: true },
      where: {
        competitorDomain: { not: null },
        conditionType: "competitor_overtake",
        projectId: project.id,
      },
    });
    const normalizedBefore = normalizeDomain(before.domain) ?? before.domain.toLowerCase();
    const affectedAlertRules = rules.filter(
      (rule) =>
        rule.competitorDomain !== null &&
        rule.competitorDomain.trim() !== ANY_TRACKED_COMPETITOR &&
        normalizeDomain(rule.competitorDomain) === normalizedBefore,
    );
    const affectedIds = affectedAlertRules.map((rule) => rule.id);
    if (affectedIds.length > 0) {
      await tx.alertRule.updateMany({
        data: { enabled: false },
        where: {
          conditionType: "competitor_overtake",
          id: { in: affectedIds },
          projectId: project.id,
        },
      });
    }
    await tx.competitor.delete({ where: { id: before.id } });
    await writeAudit(
      {
        action: "competitor.remove",
        actorId: context.auditActorId,
        before: {
          ...safeCompetitor(before),
          disabledAlertRuleIds: affectedAlertRules.map((rule) => rule.publicId),
        },
        projectId: project.id,
        targetId: requiredPublicId(before.publicId),
        targetType: "competitor",
      },
      tx,
    );
    return affectedAlertRules.length;
  });
  onCommitted?.();
  revalidateCompetitorViews();
  if (disabledAlertCount > 0) revalidateAlertViews();

  return { removed: true };
}
