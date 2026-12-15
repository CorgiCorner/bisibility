"use server";
import { updateCompetitorDetailsSchema } from "@/lib/actions/competitor-set-input";
import { recordAppAction } from "@/lib/activity/app-mutation";
import {
  brandNameDraftSchema,
  brandNameIdentityConflict,
} from "@/lib/ai-tracking/brand-name-schema";
import { ALERT_RULE_TEXT_MAX_LENGTH, ANY_TRACKED_COMPETITOR } from "@/lib/alerts/schema";
import { writeAudit } from "@/lib/auth/audit";
import { normalizeCompetitorDomain } from "@/lib/competitors/types";
import { prisma } from "@/lib/db/prisma";
import { normalizeDomain } from "@/lib/domains/normalize";
import { Prisma } from "@/lib/generated/prisma/client";
import { trackedProjectDomain } from "@/lib/schemas/project";
import {
  getActionActor,
  parseActionInput,
  requireProjectScope,
  revalidateAlertViews,
  revalidateCompetitorViews,
} from "./_shared";

const select = {
  aliases: true,
  domain: true,
  excludedNames: true,
  id: true,
  label: true,
  publicId: true,
  source: true,
} as const;

function auditValue(row: {
  aliases: string[];
  domain: string;
  excludedNames?: string[];
  publicId: string;
  source: string;
}) {
  return {
    aliases: row.aliases,
    domain: row.domain,
    ...(row.excludedNames !== undefined ? { excludedNames: row.excludedNames } : {}),
    id: row.publicId,
    source: row.source,
  };
}

export async function updateCompetitorDetails(input: unknown) {
  const data = parseActionInput(updateCompetitorDetailsSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "update", data.projectId, {
    type: "competitor",
  });
  const ownDomain = normalizeCompetitorDomain(trackedProjectDomain(project.domain) ?? "");
  if (ownDomain && data.domain === ownDomain) {
    throw new Error("Cannot add the project's own domain as a competitor.");
  }
  try {
    let migratedAnyAlerts = false;
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "competitors" WHERE "projectId" = ${project.id} AND "publicId" = ${data.competitorId} FOR UPDATE`,
      );
      const before = await tx.competitor.findFirst({
        select,
        where: { projectId: project.id, publicId: data.competitorId },
      });
      if (!before) throw new Error("Competitor not found.");
      const nextExcludedNames = data.excludedNames ?? before.excludedNames ?? [];
      if (nextExcludedNames.length > 0) {
        const separated = brandNameDraftSchema.safeParse({
          aliases: data.aliases,
          excludedNames: nextExcludedNames,
        });
        if (!separated.success) {
          throw new Error(separated.error.issues[0].message);
        }
        const identityConflict = brandNameIdentityConflict(nextExcludedNames, {
          domain: data.domain,
          label: before.label,
        });
        if (identityConflict) {
          throw new Error(identityConflict);
        }
      }
      const after = await tx.competitor.update({
        data: {
          aliases: data.aliases,
          domain: data.domain,
          ...(data.excludedNames !== undefined ? { excludedNames: data.excludedNames } : {}),
          ...(before.domain !== data.domain
            ? { evidence: Prisma.DbNull, source: "manual" as const }
            : {}),
        },
        select,
        where: { id: before.id },
      });
      const migratedAlertRuleIds: string[] = [];
      if (before.domain.toLowerCase() !== data.domain.toLowerCase()) {
        const normalizedBefore = normalizeDomain(before.domain) ?? before.domain.toLowerCase();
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
        const matchingRules = rules.filter(
          (rule) =>
            rule.competitorDomain !== null &&
            rule.competitorDomain.trim() !== ANY_TRACKED_COMPETITOR &&
            normalizeDomain(rule.competitorDomain) === normalizedBefore,
        );
        const matchingIds = matchingRules.map((rule) => rule.id);
        if (matchingIds.length > 0) {
          if (data.domain.length > ALERT_RULE_TEXT_MAX_LENGTH) {
            throw new Error(
              `Competitor domain exceeds the ${ALERT_RULE_TEXT_MAX_LENGTH}-character alert rule limit.`,
            );
          }
          await tx.$executeRaw(
            Prisma.sql`UPDATE "triggered_alerts"
              SET "payload" = CASE
                WHEN "payload" IS NULL OR jsonb_typeof("payload") <> 'object'
                  THEN jsonb_build_object('competitorDomain', ${before.domain}::text)
                ELSE "payload" || jsonb_build_object('competitorDomain', ${before.domain}::text)
              END
              WHERE "ruleId" IN (${Prisma.join(matchingIds)})
                AND ("payload" IS NULL OR jsonb_typeof("payload") <> 'object' OR NOT ("payload" ? 'competitorDomain'))`,
          );
          await tx.alertRule.updateMany({
            data: { competitorDomain: data.domain },
            where: {
              conditionType: "competitor_overtake",
              id: { in: matchingIds },
              projectId: project.id,
            },
          });
          migratedAnyAlerts = true;
          for (const rule of matchingRules) {
            if (rule.publicId) migratedAlertRuleIds.push(rule.publicId);
          }
        }
      }
      const resultValue = auditValue(after);
      await writeAudit(
        {
          action: "competitor.details.update",
          actorId: actor.id,
          after:
            migratedAlertRuleIds.length > 0
              ? { ...resultValue, migratedAlertRuleIds }
              : resultValue,
          before: auditValue(before),
          projectId: project.id,
          targetId: before.publicId,
          targetType: "competitor",
        },
        tx,
      );
      return resultValue;
    });
    recordAppAction(actor);
    revalidateCompetitorViews();
    if (migratedAnyAlerts) revalidateAlertViews();
    return result;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("This domain is already in your competitors.");
    }
    throw error;
  }
}
