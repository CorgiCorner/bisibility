import "server-only";
import type { PaidCallPayment } from "@/lib/action-payment/paid-call";
import { backlinksRates } from "@/lib/cost-estimate/provider-rates";
import { ProviderLookupSignal, paidProviderCall } from "@/lib/provider-lookups/paid-call";
import { LIST_PROVIDER_RATE_CONTEXT } from "@/lib/provider-rates/resolver";
import { requestCostLimit } from "@/lib/provider-usage/request-cost-limit";
import type { ProviderRequestOrigin } from "@/lib/provider-usage/surface";
import type { BacklinkTargetScope } from "@/lib/providers/types";
import type { BacklinksSource } from "./context";
import {
  paidBacklinksCallInput,
  providerBacklinksTarget,
  requiredBacklinksRate,
} from "./provider-call";

export function referringDomainsEstimate(input: { limit: number; source: BacklinksSource }) {
  const rates = backlinksRates(input.source.provider.id);
  return requiredBacklinksRate({
    context: LIST_PROVIDER_RATE_CONTEXT,
    itemCount: input.limit,
    rate: rates.referringDomains,
    source: input.source,
  });
}

export async function fetchReferringDomainsPage(input: {
  correlationId?: string;
  includeSubdomains: boolean;
  limit: number;
  maxCostCents?: number;
  offset: number;
  onNotDispatched?: () => void;
  onProviderCall?: () => void;
  origin: ProviderRequestOrigin;
  payment?: PaidCallPayment;
  projectId: string;
  scope: BacklinkTargetScope;
  source: BacklinksSource;
  target: string;
}) {
  const fetchFn = input.source.provider.fetchReferringDomains;
  if (!fetchFn) {
    throw new ProviderLookupSignal({ ok: false, reason: "no_source" });
  }
  const rates = backlinksRates(input.source.provider.id);
  const target = providerBacklinksTarget(input);
  return paidProviderCall({
    ...paidBacklinksCallInput({
      ...input,
      costLimit:
        input.maxCostCents === undefined ? undefined : requestCostLimit(input.maxCostCents),
    }),
    payment: input.payment,
    correlationId: input.correlationId,
    onNotDispatched: input.onNotDispatched,
    call: (credentials, usage) => {
      input.onProviderCall?.();
      return fetchFn(credentials, {
        ...target,
        limit: input.limit,
        offset: input.offset,
        attribution: usage,
        tag: usage?.tag,
      });
    },
    itemCount: input.limit,
    rate: rates.referringDomains,
  });
}
