import {
  aliasesSchema,
  BRAND_NAME_OVERLAP_MESSAGE,
  brandNameDraftSchema,
  brandNameIdentityConflict,
  excludedNamesSchema,
} from "@/lib/ai-tracking/brand-name-schema";
import { addManagedCompetitorSchema } from "@/lib/competitors/types";
import { isPublicIdOfType } from "@/lib/db/public-id";
import { z } from "zod";

export { aliasesSchema, brandNameDraftSchema, excludedNamesSchema };

const referenceSchema = <Prefix extends "cmp" | "pmkt" | "prj">(prefix: Prefix) =>
  z
    .string()
    .trim()
    .refine((value) => isPublicIdOfType(value, prefix), `Use a ${prefix}_ reference.`);

const existingDomainSchema = addManagedCompetitorSchema.pick({ domain: true, projectId: true });

const normalizedSuggestionDomainSchema = z
  .string()
  .trim()
  .superRefine((domain, context) => {
    const parsed = existingDomainSchema.safeParse({
      domain,
      projectId: "prj_abcdefghijklmnopqrstuvwx",
    });
    if (!parsed.success || parsed.data.domain !== domain) {
      context.addIssue({ code: "custom", message: "Use a normalized bare domain." });
    }
  });

const projectIdSchema = referenceSchema("prj");

export const confirmSuggestedCompetitorSchema = z.object({
  domain: normalizedSuggestionDomainSchema,
  projectId: projectIdSchema,
});

export const dismissCompetitorSuggestionSchema = confirmSuggestedCompetitorSchema;

export const addManualCompetitorSchema = addManagedCompetitorSchema
  .pick({ domain: true, label: true })
  .extend({
    aliases: aliasesSchema,
    excludedNames: excludedNamesSchema.default([]),
    projectId: projectIdSchema,
  });

export const updateCompetitorAliasesSchema = z
  .object({
    aliases: aliasesSchema,
    competitorId: referenceSchema("cmp"),
    excludedNames: excludedNamesSchema.optional(),
    projectId: projectIdSchema,
  })
  .superRefine((value, context) => {
    if (!value.excludedNames) return;
    const parsed = brandNameDraftSchema.safeParse({
      aliases: value.aliases,
      excludedNames: value.excludedNames,
    });
    if (parsed.success) return;
    for (const issue of parsed.error.issues) {
      if (issue.message !== BRAND_NAME_OVERLAP_MESSAGE) continue;
      context.addIssue({
        code: "custom",
        message: issue.message,
        path: issue.path,
      });
    }
  });

export const replaceCompetitorMarketsSchema = z.object({
  competitorId: referenceSchema("cmp"),
  marketIds: z.array(referenceSchema("pmkt")).superRefine((marketIds, context) => {
    if (new Set(marketIds).size !== marketIds.length) {
      context.addIssue({ code: "custom", message: "Markets must be unique." });
    }
  }),
  projectId: projectIdSchema,
  scopePolicy: z.enum(["all_markets", "selected_markets"]),
});

export const skipCompetitorSetupSchema = z.object({ projectId: projectIdSchema });

export const competitorDetailsSchema = addManagedCompetitorSchema
  .pick({
    domain: true,
  })
  .extend({
    aliases: aliasesSchema,
    excludedNames: excludedNamesSchema.optional(),
  });
export const competitorDetailsFormSchema = competitorDetailsSchema.superRefine((value, context) => {
  const excludedNames = value.excludedNames ?? [];
  if (excludedNames.length === 0) return;
  const identityConflict = brandNameIdentityConflict(excludedNames, { domain: value.domain });
  if (identityConflict) {
    context.addIssue({
      code: "custom",
      message: identityConflict,
      path: ["excludedNames"],
    });
  }
  const parsed = brandNameDraftSchema.safeParse({
    aliases: value.aliases,
    excludedNames,
  });
  if (parsed.success) return;
  for (const issue of parsed.error.issues) {
    if (issue.message !== BRAND_NAME_OVERLAP_MESSAGE) continue;
    context.addIssue({
      code: "custom",
      message: issue.message,
      path: ["excludedNames"],
    });
  }
});
export const updateCompetitorDetailsSchema = competitorDetailsSchema.extend({
  competitorId: referenceSchema("cmp"),
  projectId: projectIdSchema,
});
export type CompetitorDetails = z.output<typeof competitorDetailsSchema>;
export type UpdateCompetitorDetailsInput = z.input<typeof updateCompetitorDetailsSchema>;
