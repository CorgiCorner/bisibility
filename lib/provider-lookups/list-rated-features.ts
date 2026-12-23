import type { ProviderCostFeature } from "@/lib/generated/prisma/client";

const LIST_RATED_FEATURES = [
  "backlinks",
  "domain_overview",
  "ai_visibility",
  "prompt_research",
  "ai_tracking",
  "prompt_explorer",
] as const satisfies readonly ProviderCostFeature[];
type ListRatedFeature = (typeof LIST_RATED_FEATURES)[number];

/** Priced only from the list, so no rate of the connection has to be loaded. */
export function isListRatedFeature(feature: ProviderCostFeature): feature is ListRatedFeature {
  return LIST_RATED_FEATURES.some((listed) => listed === feature);
}
