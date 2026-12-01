import type { ModelCatalogEntry } from "@/lib/providers/model/types";

export const CAPABILITY_VERSION = "responses-text-gpt6-v3";
export const FIXTURE_REVISION = "responses-synthetic-v1";
export const MODEL_ID = "gpt-6-luna";
const reviewedAt = "2026-11-17T00:00:00Z";
// Keep retired identities readable in stored evidence.
const modelIdentities = [
  { alias: MODEL_ID, snapshot: MODEL_ID },
  { alias: "gpt-4.1", snapshot: "gpt-4.1-2025-04-14" },
  { alias: "gpt-5", snapshot: "gpt-5-2025-08-07" },
] as const;

export function modelIdentity(modelId: string) {
  return modelIdentities.find((item) => item.alias === modelId || item.snapshot === modelId);
}

export function acceptsActualModel(requested: string, actual: string) {
  const entry = modelIdentity(requested);
  return (
    !!entry && (actual === requested || (requested === entry.alias && actual === entry.snapshot))
  );
}

export function catalogEntry(modelId: string): ModelCatalogEntry | null {
  if (modelId !== MODEL_ID) return null;
  return {
    providerId: "openai",
    modelId,
    sourceKind: "raw_model",
    protocol: "responses",
    capabilityVersion: CAPABILITY_VERSION,
    availability: "fixture_verified",
    text: {
      documentationUrl: `https://developers.openai.com/api/docs/models/${MODEL_ID}`,
      reviewedAt,
      fixtureRevision: FIXTURE_REVISION,
    },
    maxOutputTokens: 128000,
    temperature: false,
    search: [
      {
        mode: "openai_web_search",
        countryHint: false,
        maxCalls: 10,
        evidence: {
          documentationUrl: "https://developers.openai.com/api/docs/guides/tools-web-search",
          reviewedAt,
          fixtureRevision: FIXTURE_REVISION,
        },
      },
    ],
  };
}
