"use server";
import { withAchievementUse } from "@/lib/achievements/record-use";
import { acceptedActionPaymentSchema } from "@/lib/action-payment/schema";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { loadReferringDomains } from "@/lib/backlinks/referring-domains";
import { analyzeBacklinks, loadMoreBacklinkRows } from "@/lib/backlinks/service";
import { UnsupportedBacklinksTargetError } from "@/lib/backlinks/target";
import { REFERRING_DOMAINS_MAX_OFFSET } from "@/lib/backlinks/types";
import { captureProjectWork } from "@/lib/challenge-report/capture-project-work";
import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { z } from "zod";
import { getActionActor, parseActionInput, requireProjectScope } from "./_shared";
import { withLookupBudgetResult } from "./lookup-budget-result";

const paymentFields = {
  paymentOptionId: z.string().min(1).max(120).optional(),
  acceptedPayment: acceptedActionPaymentSchema.optional(),
  requirePayment: z.boolean().optional(),
};
const analyzeBacklinksActionSchema = z.object({
  ...paymentFields,
  estimateOnly: z.boolean().default(false),
  fresh: z.boolean().default(false),
  includeSubdomains: z.boolean().default(true),
  maxCostCents: z.number().int().nonnegative().optional(),
  mode: z.enum(["as_is", "one_per_domain"]).default("as_is"),
  projectId: z.string().trim().min(1).max(120),
  provider: z.string().trim().min(1).max(120).optional(),
  resultLimit: z
    .union([z.literal(100), z.literal(300), z.literal(500), z.literal(1000)])
    .default(100),
  target: z.string().trim().min(1),
  targetScope: z.enum(["site", "page"]).default("site"),
});

const loadMoreBacklinkRowsActionSchema = z.object({
  ...paymentFields,
  estimateOnly: z.boolean().optional(),
  snapshotRef: z.string().min(1).max(32768).optional(),
  includeSubdomains: z.boolean(),
  limit: z.number().int().min(100).max(1000).multipleOf(100),
  projectId: z.string().trim().min(1).max(120),
  provider: z.string().trim().min(1).max(120).optional(),
  target: z.string().trim().min(1),
  targetScope: z.enum(["site", "page"]),
});

function requireCostConsent(
  data: { estimateOnly?: boolean; maxCostCents?: number; acceptedPayment?: unknown },
  context: z.RefinementCtx,
) {
  if (!data.estimateOnly && data.maxCostCents === undefined && !data.acceptedPayment) {
    context.addIssue({
      code: "custom",
      path: ["maxCostCents"],
      message: "A provider cost cap or accepted payment quote is required.",
    });
  }
}

const loadReferringDomainsActionSchema = z
  .object({
    ...paymentFields,
    estimateOnly: z.boolean().optional(),
    forceRefresh: z.boolean().optional(),
    includeSubdomains: z.boolean(),
    limit: z.number().int().min(1).max(1000).default(100),
    maxCostCents: z.number().int().nonnegative().optional(),
    offset: z.number().int().min(0).max(REFERRING_DOMAINS_MAX_OFFSET).default(0),
    projectId: z.string().trim().min(1).max(120),
    provider: z.string().trim().min(1).max(120).optional(),
    snapshotRef: z.string().min(1).max(32768).optional(),
    target: z.string().trim().min(1),
    targetScope: z.enum(["site", "page"]),
  })
  .superRefine(requireCostConsent);

export type AnalyzeBacklinksActionInput = z.input<typeof analyzeBacklinksActionSchema>;
export type AnalyzeBacklinksAction = typeof analyzeBacklinksAction;
export type LoadMoreBacklinkRowsAction = typeof loadMoreBacklinkRowsAction;
export type LoadReferringDomainsAction = typeof loadReferringDomainsAction;

async function withTargetValidation<T>(run: () => Promise<T>) {
  try {
    return await withLookupBudgetResult(run);
  } catch (error) {
    if (!(error instanceof UnsupportedBacklinksTargetError)) throw error;
    return { ok: false as const, reason: "unsupported_target" as const, message: error.message };
  }
}

export async function analyzeBacklinksAction(input: unknown) {
  const data = parseActionInput(analyzeBacklinksActionSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", data.projectId, {
    type: "project",
  });

  const outcome = await withAchievementUse(actor.id, "analyzeBacklinks", data.estimateOnly, () =>
    withTargetValidation(() =>
      analyzeBacklinks(
        { actorId: actor.id, origin: APP_REQUEST_ORIGIN, projectId: project.id },
        {
          paymentOptionId: data.paymentOptionId,
          acceptedPayment: data.acceptedPayment,
          requirePayment: data.requirePayment,
          estimateOnly: data.estimateOnly,
          fresh: data.fresh,
          includeSubdomains: data.includeSubdomains,
          maxCostCents: data.maxCostCents,
          mode: data.mode,
          provider: data.provider,
          resultLimit: data.resultLimit,
          target: data.target,
          targetScope: data.targetScope,
        },
      ),
    ),
  );
  if (outcome?.ok && !data.estimateOnly && !outcome.cached) {
    recordAppAction(actor);
    captureProjectWork(actor.id, project.id);
  }
  return outcome;
}

export async function loadMoreBacklinkRowsAction(input: unknown) {
  const data = parseActionInput(loadMoreBacklinkRowsActionSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", data.projectId, {
    type: "project",
  });

  const outcome = await withTargetValidation(() =>
    loadMoreBacklinkRows(
      { actorId: actor.id, origin: APP_REQUEST_ORIGIN, projectId: project.id },
      {
        paymentOptionId: data.paymentOptionId,
        acceptedPayment: data.acceptedPayment,
        requirePayment: data.requirePayment,
        estimateOnly: data.estimateOnly,
        includeSubdomains: data.includeSubdomains,
        limit: data.limit,
        snapshotRef: data.snapshotRef,
        provider: data.provider,
        target: data.target,
        targetScope: data.targetScope,
      },
    ),
  );
  if (outcome?.ok && !data.estimateOnly && !outcome.cached) recordAppAction(actor);
  return outcome;
}

export async function loadReferringDomainsAction(input: unknown) {
  const data = parseActionInput(loadReferringDomainsActionSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", data.projectId, {
    type: "project",
  });

  const outcome = await withTargetValidation(() =>
    loadReferringDomains(
      { actorId: actor.id, origin: APP_REQUEST_ORIGIN, projectId: project.id },
      {
        paymentOptionId: data.paymentOptionId,
        acceptedPayment: data.acceptedPayment,
        requirePayment: data.estimateOnly ? Boolean(data.requirePayment) : true,
        estimateOnly: data.estimateOnly,
        forceRefresh: data.forceRefresh,
        includeSubdomains: data.includeSubdomains,
        limit: data.limit,
        maxCostCents: data.maxCostCents,
        offset: data.offset,
        provider: data.provider,
        snapshotRef: data.snapshotRef,
        target: data.target,
        targetScope: data.targetScope,
      },
    ),
  );
  if (outcome?.ok && !data.estimateOnly && !outcome.cached) recordAppAction(actor);
  return outcome;
}
