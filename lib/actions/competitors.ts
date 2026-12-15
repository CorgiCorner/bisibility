"use server";
import { acceptedActionPaymentSchema } from "@/lib/action-payment/schema";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { withCapacityFailure } from "@/lib/capacity/action";
import { discoverOrganicCompetitors } from "@/lib/competitors/discover";
import { readCachedOrganicCompetitors } from "@/lib/competitors/discovery-market";
import {
  addManagedCompetitorFor,
  removeManagedCompetitorFor,
  renameManagedCompetitorFor,
} from "@/lib/competitors/service";
import {
  addManagedCompetitorSchema,
  removeManagedCompetitorSchema,
  renameManagedCompetitorSchema,
} from "@/lib/competitors/types";
import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { z } from "zod";
import { getActionActor, parseActionInput, requireProjectScope } from "./_shared";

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

const discoverOrganicCompetitorsSchema = z
  .object({
    acceptedPayment: acceptedActionPaymentSchema.optional(),
    estimateOnly: z.boolean().optional(),
    forceRefresh: z.boolean().optional(),
    languageCode: z.string().trim().min(2).max(12).optional(),
    limit: z.number().int().min(1).max(100).default(25),
    locationCode: z.number().int().positive().optional(),
    locationId: z.string().trim().min(1).max(120).optional(),
    maxCostCents: z.number().int().nonnegative().optional(),
    paymentOptionId: z.string().min(1).max(120).optional(),
    projectId: z.string().trim().min(1).max(120),
    requirePayment: z.boolean().optional(),
    target: z.string().trim().min(1).optional(),
    targetKeywordsCount: z.number().int().nonnegative().optional(),
  })
  .superRefine(requireCostConsent);

export type DiscoverOrganicCompetitorsAction = typeof discoverOrganicCompetitorsAction;
export type ReadCachedOrganicCompetitorsAction = typeof readCachedOrganicCompetitorsAction;

const readCachedOrganicCompetitorsSchema = z.object({
  languageCode: z.string().trim().min(2).max(12).optional(),
  limit: z.number().int().min(1).max(100).default(25),
  locationCode: z.number().int().positive().optional(),
  locationId: z.string().trim().min(1).max(120).optional(),
  projectId: z.string().trim().min(1).max(120),
  target: z.string().trim().min(1).optional(),
  targetKeywordsCount: z.number().int().nonnegative().optional(),
});

export async function addManagedCompetitor(input: unknown) {
  return withCapacityFailure(async () => {
    const data = parseActionInput(addManagedCompetitorSchema, input);
    const actor = await getActionActor();
    const actionResult = await addManagedCompetitorFor(
      data,
      { actor, auditActorId: actor.id },
      () => recordAppAction(actor),
    );
    return actionResult;
  });
}

export async function renameManagedCompetitor(input: unknown) {
  const data = parseActionInput(renameManagedCompetitorSchema, input);
  const actor = await getActionActor();
  const actionResult = await renameManagedCompetitorFor(
    data,
    { actor, auditActorId: actor.id },
    () => recordAppAction(actor),
  );
  return actionResult;
}

export async function removeManagedCompetitor(input: unknown) {
  const data = parseActionInput(removeManagedCompetitorSchema, input);
  const actor = await getActionActor();
  const actionResult = await removeManagedCompetitorFor(
    data,
    { actor, auditActorId: actor.id },
    () => recordAppAction(actor),
  );
  return actionResult;
}

export async function discoverOrganicCompetitorsAction(input: unknown) {
  const data = parseActionInput(discoverOrganicCompetitorsSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", data.projectId, {
    type: "project",
  });
  const outcome = await discoverOrganicCompetitors(
    { actorId: actor.id, origin: APP_REQUEST_ORIGIN, projectId: project.id },
    {
      acceptedPayment: data.acceptedPayment,
      estimateOnly: data.estimateOnly,
      forceRefresh: data.forceRefresh,
      languageCode: data.languageCode,
      limit: data.limit,
      locationCode: data.locationCode,
      locationId: data.locationId,
      maxCostCents: data.maxCostCents,
      paymentOptionId: data.paymentOptionId,
      requirePayment: data.estimateOnly ? Boolean(data.requirePayment) : true,
      target: data.target ?? project.domain ?? undefined,
      targetKeywordsCount: data.targetKeywordsCount,
    },
  );
  if (outcome?.ok && !data.estimateOnly && !outcome.cached) {
    recordAppAction(actor);
  }
  return outcome;
}

export async function readCachedOrganicCompetitorsAction(input: unknown) {
  const data = parseActionInput(readCachedOrganicCompetitorsSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", data.projectId, {
    type: "project",
  });
  const target = data.target ?? project.domain ?? undefined;
  if (!target) return null;
  return readCachedOrganicCompetitors({
    languageCode: data.languageCode,
    limit: data.limit,
    locationCode: data.locationCode,
    locationId: data.locationId,
    projectId: project.id,
    target,
    targetKeywordsCount: data.targetKeywordsCount,
  });
}
