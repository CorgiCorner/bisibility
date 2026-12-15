import { withRequestUsage } from "@/lib/analytics/request-usage-context";
import "server-only";
import type {
  ActionPaymentOption,
  ActionPaymentQuote,
  ActionPaymentReceipt,
} from "@/lib/action-payment/contract";
import { type ActionPaymentInput, paymentFailure } from "@/lib/action-payment/session";
import { ActionPaymentError } from "@/lib/action-payment/token";
import { competitorsDomainRate } from "@/lib/cost-estimate/provider-rates";
import { prisma } from "@/lib/db/prisma";
import { domainOverviewCacheTtlSeconds } from "@/lib/domain-overview/cache";
import {
  type DomainOverviewSource,
  domainOverviewProject,
  domainOverviewSource,
} from "@/lib/domain-overview/context";
import {
  domainPaymentEstimate,
  domainPaymentReceipt,
  prepareDomainPayment,
} from "@/lib/domain-overview/payment";
import { normalizeDomain } from "@/lib/domains/normalize";
import { readProviderLookupCache, withProviderLookupCache } from "@/lib/provider-lookups/cache";
import {
  type ProviderLookupFailure,
  ProviderLookupSignal,
  paidProviderCall,
  requiredEstimatedCostCents,
} from "@/lib/provider-lookups/paid-call";
import { withProjectCachePolicy } from "@/lib/provider-lookups/project-cache-policy";
import { LIST_PROVIDER_RATE_CONTEXT } from "@/lib/provider-rates/resolver";
import type { ProviderRequestOrigin } from "@/lib/provider-usage/surface";
import type { OrganicCompetitorRow } from "@/lib/providers/types";
import {
  applyTargetKeywordsOverlap,
  type CachedDiscoveryEntry,
  discoveryCacheKey,
  resolveDiscoveryMarket,
} from "./discovery-market";

export type DiscoverOrganicCompetitorsContext = {
  actorId?: string | null;
  origin: ProviderRequestOrigin;
  projectId: string;
};

export type DiscoverOrganicCompetitorsOptions = ActionPaymentInput & {
  estimateOnly?: boolean;
  forceRefresh?: boolean;
  languageCode?: string;
  limit?: number;
  locationCode?: number;
  locationId?: string;
  maxCostCents?: number;
  target?: string;
  targetKeywordsCount?: number;
};

export type OrganicCompetitorDiscoveryEstimate = {
  cached: boolean;
  costCents: number;
  estimate: true;
  estimatedCostCents: number;
  ok: true;
  payment?: ActionPaymentQuote;
  paymentOptions?: ActionPaymentOption[];
  provider: string;
  target: string;
};

export type OrganicCompetitorDiscoveryResult =
  | {
      cached: boolean;
      costCents: number;
      fetchedAt: string;
      ok: true;
      payment?: ActionPaymentReceipt;
      provider: string;
      rows: OrganicCompetitorRow[];
      target: string;
      totalCount: number;
    }
  | OrganicCompetitorDiscoveryEstimate
  | ProviderLookupFailure;

function competitorEstimateCents(limit: number, source: DomainOverviewSource) {
  return requiredEstimatedCostCents({
    context: LIST_PROVIDER_RATE_CONTEXT,
    itemCount: limit,
    providerId: source.provider.id,
    rate: competitorsDomainRate(source.provider.id),
  });
}

async function resolveTargetDomain(projectId: string, rawTarget?: string) {
  if (rawTarget?.trim()) {
    const normalized = normalizeDomain(rawTarget);
    if (normalized) return normalized;
  }
  const row = await prisma.project.findFirst({
    select: { domain: true },
    where: { id: projectId },
  });
  return normalizeDomain(row?.domain ?? "");
}

export function discoverOrganicCompetitors(
  context: DiscoverOrganicCompetitorsContext,
  options: DiscoverOrganicCompetitorsOptions,
): Promise<OrganicCompetitorDiscoveryResult> {
  return withRequestUsage(
    {
      projectId: context.projectId,
      actorId: context.actorId,
      source: context.origin.source,
      feature: "domain_overview",
    },
    () => discoverOrganicCompetitorsImpl(context, options),
  );
}

async function discoverOrganicCompetitorsImpl(
  context: DiscoverOrganicCompetitorsContext,
  options: DiscoverOrganicCompetitorsOptions,
): Promise<OrganicCompetitorDiscoveryResult> {
  try {
    const project = await domainOverviewProject(context.projectId);
    const source = project ? domainOverviewSource(project, options.paymentOptionId) : null;
    if (!project || !source?.provider.fetchOrganicCompetitors) {
      if (options.requirePayment || options.acceptedPayment || options.paymentOptionId) {
        throw new ActionPaymentError("payment_unavailable");
      }
      return { ok: false, reason: "no_source" };
    }

    const target = await resolveTargetDomain(project.id, options.target);
    if (!target) {
      return { ok: false, reason: "no_source" };
    }
    const market = await resolveDiscoveryMarket(options);
    if (!market) {
      return { ok: false, reason: "unsupported_location" };
    }
    const { languageCode, location, locationCode } = market;
    const limit = Math.max(1, Math.min(100, Math.trunc(options.limit ?? 25)));
    const fetchCompetitors = source.provider.fetchOrganicCompetitors;

    return await withProjectCachePolicy(
      project.lookupCacheTtlSeconds,
      async (): Promise<OrganicCompetitorDiscoveryResult> => {
        const key = discoveryCacheKey({
          languageCode,
          limit,
          locationCode,
          projectId: project.id,
          providerId: source.provider.id,
          target,
        });
        const ttlSeconds = domainOverviewCacheTtlSeconds();
        const cached = options.forceRefresh
          ? null
          : await readProviderLookupCache<CachedDiscoveryEntry>(key);
        const estimatedCostCents = cached ? 0 : competitorEstimateCents(limit, source);
        const payment = await prepareDomainPayment(
          context,
          options,
          project,
          source,
          [
            "competitors_discover",
            target,
            locationCode,
            languageCode,
            limit,
            Boolean(options.forceRefresh),
          ],
          [
            {
              key: "competitors",
              costCents: estimatedCostCents,
              quantity: limit,
              cached: Boolean(cached),
              freeUntil: cached
                ? new Date(Date.parse(cached.fetchedAt) + ttlSeconds * 1000).toISOString()
                : undefined,
            },
          ],
        );

        if (options.estimateOnly) {
          return {
            ...domainPaymentEstimate(payment, project),
            cached: Boolean(cached),
            costCents: estimatedCostCents,
            estimate: true,
            estimatedCostCents,
            ok: true,
            provider: source.provider.id,
            target,
          };
        }

        if (
          options.maxCostCents !== undefined &&
          (options.maxCostCents === 0 ? !cached : estimatedCostCents > options.maxCostCents)
        ) {
          return { ok: false, estimatedCostCents, reason: "cost_limit_exceeded" };
        }

        try {
          const lookup = await withProviderLookupCache<CachedDiscoveryEntry>({
            fresh: options.forceRefresh,
            key,
            read: async () => readProviderLookupCache<CachedDiscoveryEntry>(key),
            ttlSeconds,
            load: async () => {
              const result = await paidProviderCall({
                connection: source.connection,
                credential: context.origin.credential,
                feature: "domain_overview",
                itemCount: limit,
                payment: payment?.child("competitors"),
                projectId: project.id,
                provider: source.provider,
                rate: competitorsDomainRate(source.provider.id),
                source: context.origin.source,
                trigger: "manual",
                call: (credentials, usage) =>
                  fetchCompetitors(credentials, {
                    attribution: usage,
                    includeSubdomains: true,
                    languageCode,
                    limit,
                    location,
                    locationCode,
                    tag: usage?.tag,
                    target,
                    targetKeywordsCount: options.targetKeywordsCount,
                  }),
              });
              return { ...result, fetchedAt: new Date().toISOString() };
            },
          });
          if (lookup.status === "contended") {
            return { ok: false, reason: "provider_error" };
          }
          return {
            cached: lookup.cached,
            costCents: lookup.cached ? 0 : lookup.value.costCents,
            fetchedAt: lookup.value.fetchedAt,
            ok: true,
            provider: source.provider.id,
            rows: applyTargetKeywordsOverlap(lookup.value.rows, options.targetKeywordsCount),
            target,
            totalCount: lookup.value.totalCount,
            ...domainPaymentReceipt(payment),
          };
        } catch (error) {
          const failure =
            paymentFailure(error) ?? (error instanceof ProviderLookupSignal ? error.outcome : null);
          if (failure) {
            return { ...failure, ...(payment?.hasAttempted ? domainPaymentReceipt(payment) : {}) };
          }
          if (payment?.hasAttempted) {
            return { ok: false, reason: "provider_error", ...domainPaymentReceipt(payment) };
          }
          throw error;
        }
      },
    );
  } catch (error) {
    const failure = paymentFailure(error);
    if (failure) return failure;
    throw error;
  }
}
