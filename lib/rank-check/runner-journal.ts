import "server-only";
import { pagesPerCheck } from "@/lib/cost-estimate/estimate";
import { prisma } from "@/lib/db/prisma";
import { LIST_PROVIDER_RATE_CONTEXT } from "@/lib/provider-rates/resolver";
import { ownCredentialVersion } from "@/lib/provider-usage/credential-version";
import { createProviderRequestJournal } from "@/lib/provider-usage/request-journal";
import type { ProviderRequestAttribution } from "@/lib/provider-usage/tag";
import type { providerAllocationMetadata } from "@/lib/providers/runtime-allocation-metadata";
import type { SerpDepth } from "@/lib/serp/constants";
import { estimatedRankCheckCostCents } from "./default-cost";
import type { RunCheckInput } from "./runner-input";

export type RunnerRequestJournal = ReturnType<typeof createProviderRequestJournal>;

/** Own-credential accounting for every provider request of one check; null when nothing is billed here. */
export function runnerRequestJournal(
  input: RunCheckInput,
  provider: string,
  requestedDepth: SerpDepth,
  providerUsage: ProviderRequestAttribution | undefined,
  allocation: ReturnType<typeof providerAllocationMetadata>,
  hosted: boolean,
): RunnerRequestJournal | null {
  if (
    hosted ||
    !input.connection.id ||
    !input.projectId ||
    !providerUsage ||
    allocation?.kind !== "billable"
  )
    return null;
  return createProviderRequestJournal(prisma, {
    attribution: providerUsage,
    logicalOperationKey: input.payment?.operationKey,
    costLimit: input.payment?.costLimit,
    beforeFence: input.definitionFence,
    beforeReserve: input.definitionBeforeReserve,
    connectionId: input.connection.id,
    projectId: input.projectId,
    provider,
    keywordId: input.keyword.id,
    unit: allocation.allocationUnit,
    credentialVersion: ownCredentialVersion(
      provider,
      input.connection.id,
      input.connection.credentialsEncrypted,
    ),
    // One read: every provider request of the check is admitted and priced on its own.
    estimate: {
      cents: (
        estimatedRankCheckCostCents(
          provider,
          requestedDepth,
          input.connection.costPerCheckCents,
          input.connection.rateContext ?? LIST_PROVIDER_RATE_CONTEXT,
          { restoreAlteredSerpResults: input.restoreAlteredSerpResults },
        ) ?? 0
      ).toFixed(4),
      units: String(pagesPerCheck(requestedDepth)),
    },
  });
}
