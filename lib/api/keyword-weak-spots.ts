import "server-only";
import {
  isKeywordWeakSpotsEstimate,
  type KeywordWeakSpotsEstimate,
  type KeywordWeakSpotsSuccess,
  WEAK_SPOT_MAX_KEYWORDS,
} from "@/lib/keyword-research/weak-spots";
import { findKeywordWeakSpots } from "@/lib/keyword-research/weak-spots-service";
import { ProviderCallError } from "@/lib/providers/call-error";
import { canonicalKeySchema } from "@/lib/schemas/keyword";
import { countrySeed } from "@/lib/serp/location";
import { z } from "zod";
import { actionPaymentInputFromWire, paymentBodyFields, paymentResource } from "./action-payment";
import type { ApiContext } from "./context";
import { lookupError } from "./keyword-research";
import { serpStrengthResource, weakSpotsResource } from "./keyword-serp-resource";
import { requireApiPublicId } from "./public-id";
import { providerOrigin } from "./request-origin";
import { errorResponse, resourceResponse } from "./responses";
import { scopedProject } from "./surface";

export const weakSpotsBodySchema = z.object({
  ...paymentBodyFields,
  connection_id: z.string().trim().min(1).max(120).optional(),
  estimate_only: z.boolean().default(false),
  fresh: z.boolean().default(false),
  keywords: z.array(z.string().trim().min(1).max(80)).min(1).max(WEAK_SPOT_MAX_KEYWORDS),
  // The key shape alone accepts any two letters, and resolving an unknown country would throw.
  location_key: canonicalKeySchema
    .refine((value) => countrySeed(value.slice(0, 2)) !== null, "Choose a supported location.")
    .optional(),
  max_cost_cents: z.number().int().nonnegative().optional(),
});

/** The same fields as a finished check, so an estimate reads as a run that checked nothing. */
function estimateResource(result: KeywordWeakSpotsEstimate) {
  return {
    cached_count: result.cachedCount,
    checked_count: 0,
    checked_count_estimate: result.checkCount,
    cost_cents: 0,
    estimate: true,
    estimated_cost_cents: result.costCents,
    failed_count: 0,
    ...paymentResource(result),
    provider: result.provider,
    ranks_unavailable: false,
    rows: [],
  };
}

function weakSpotsResponse(result: KeywordWeakSpotsSuccess) {
  return {
    cached_count: result.cachedCount,
    checked_count: result.checkedCount,
    cost_cents: result.costCents,
    failed_count: result.failedCount,
    ...paymentResource(result),
    provider: result.provider,
    ranks_unavailable: result.ranksUnavailable,
    rows: result.rows.map((row) => ({
      keyword: row.keyword,
      serp_strength: serpStrengthResource(row.serpStrength),
      weak_spots: weakSpotsResource(row.serpStrength),
    })),
  };
}

/** Only the account owner can lift the restriction, so this is not reported as an API fault. */
function accountRestrictedResponse(ctx: ApiContext, error: ProviderCallError) {
  return errorResponse(
    "provider_unavailable",
    "The provider account is restricted. Resolve the restriction with the provider before retrying.",
    422,
    {
      headers: ctx.headers,
      instance: ctx.instance,
      ...(error.costCents === null ? {} : { problemDetails: { cost_cents: error.costCents } }),
    },
  );
}

export async function postKeywordWeakSpots(ctx: ApiContext, projectId: string) {
  const scoped = scopedProject(ctx, projectId);
  if (scoped) return scoped;
  const input = weakSpotsBodySchema.parse(await ctx.req.json());
  const connectionId = input.connection_id
    ? requireApiPublicId(input.connection_id, "conn")
    : undefined;
  try {
    const result = await findKeywordWeakSpots({
      ...actionPaymentInputFromWire(input),
      actorId: ctx.actorId,
      connectionId,
      estimateOnly: input.estimate_only,
      fresh: input.fresh,
      keywords: input.keywords,
      locationKey: input.location_key,
      maxCostCents: input.max_cost_cents,
      origin: providerOrigin(ctx.origin),
      projectId: ctx.auth.project.id,
    });
    if (!result.ok) return lookupError(ctx, result);
    return resourceResponse(
      isKeywordWeakSpotsEstimate(result) ? estimateResource(result) : weakSpotsResponse(result),
      { headers: ctx.headers },
    );
  } catch (error) {
    if (error instanceof ProviderCallError && error.code === "provider_account_restricted")
      return accountRestrictedResponse(ctx, error);
    throw error;
  }
}
