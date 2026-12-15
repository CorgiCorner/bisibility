import { withRequestUsage } from "@/lib/analytics/request-usage-context";
import "server-only";
import { paymentFailure } from "@/lib/action-payment/session";
import { ActionPaymentError } from "@/lib/action-payment/token";
import { ProviderLookupSignal } from "@/lib/provider-lookups/paid-call";
import type { ReferringDomainRow } from "@/lib/providers/types";
import { invalidateBacklinksCache } from "./cache";
import { backlinksProject, backlinksSource } from "./context";
import { BacklinksSnapshotExpiredError } from "./errors";
import {
  backlinksPaymentEstimate,
  backlinksPaymentReceipt,
  prepareBacklinksPayment,
} from "./payment";
import { assertBacklinksMaxCost } from "./provider-call";
import { fetchReferringDomainsPage, referringDomainsEstimate } from "./referring-domains-call";
import {
  claimReferringDomainsUpdate,
  finishReferringDomainsUpdate,
  releaseUnsentReferringDomainsUpdate,
} from "./referring-domains-claim";
import { findCurrentBacklinksSnapshot, snapshotMode, snapshotProvider } from "./snapshot";
import { openBacklinksSnapshotReference } from "./snapshot-reference";
import { publicReferringDomains } from "./stored";
import { normalizeBacklinksTarget } from "./target";
import {
  type BacklinksServiceContext,
  type LoadReferringDomainsOptions,
  REFERRING_DOMAINS_MAX_OFFSET,
  type ReferringDomainsOutcome,
  type ReferringDomainsPageData,
} from "./types";

function mergeReferringDomainRows(
  existing: ReferringDomainRow[],
  incoming: ReferringDomainRow[],
): ReferringDomainRow[] {
  const byDomain = new Map<string, ReferringDomainRow>();
  for (const row of existing) byDomain.set(row.domain.toLowerCase(), row);
  for (const row of incoming) byDomain.set(row.domain.toLowerCase(), row);
  return [...byDomain.values()];
}

export function loadReferringDomains(
  context: BacklinksServiceContext,
  options: LoadReferringDomainsOptions,
): Promise<ReferringDomainsOutcome> {
  return withRequestUsage(
    {
      projectId: context.projectId,
      actorId: context.actorId,
      source: context.origin.source,
      feature: "backlinks",
    },
    () => loadReferringDomainsImpl(context, options),
  );
}

async function loadReferringDomainsImpl(
  context: BacklinksServiceContext,
  options: LoadReferringDomainsOptions,
): Promise<ReferringDomainsOutcome> {
  try {
    const normalized = normalizeBacklinksTarget(options.target, options.targetScope);
    const limit = Math.max(1, Math.min(1_000, Math.trunc(options.limit ?? 100)));
    const offset = Math.max(0, Math.trunc(options.offset ?? 0));
    if (offset > REFERRING_DOMAINS_MAX_OFFSET) {
      throw new BacklinksSnapshotExpiredError();
    }
    const input = {
      includeSubdomains: normalized.scope === "site" ? options.includeSubdomains : false,
      scope: normalized.scope,
      target: normalized.target,
    };
    const now = new Date();
    const project = await backlinksProject(context.projectId);
    if (!project) {
      if (options.requirePayment || options.acceptedPayment) {
        throw new ActionPaymentError("payment_unavailable");
      }
      return { ok: false, reason: "no_source" };
    }
    const reference = options.snapshotRef
      ? openBacklinksSnapshotReference(options.snapshotRef, project.id)
      : null;
    if (options.snapshotRef && !reference) {
      throw new BacklinksSnapshotExpiredError();
    }
    const snapshot = await findCurrentBacklinksSnapshot({
      ...input,
      now,
      projectId: project.id,
      provider: options.provider === "unknown" ? undefined : options.provider,
      ...(reference ? { snapshotId: reference.id } : {}),
    });
    if (options.snapshotRef && (!snapshot || snapshot.id !== reference?.id)) {
      throw new BacklinksSnapshotExpiredError();
    }
    const snapshotRecord = snapshot as (typeof snapshot & { referringDomains?: unknown }) | null;
    if (!snapshotRecord) {
      throw new BacklinksSnapshotExpiredError();
    }
    const existing = publicReferringDomains(snapshotRecord.referringDomains);
    if (offset > 0) {
      if (!snapshotRecord || !existing) {
        throw new BacklinksSnapshotExpiredError();
      }
      if (existing.hasMore === false) {
        throw new BacklinksSnapshotExpiredError();
      }
      if (existing.nextOffset !== undefined && offset !== existing.nextOffset) {
        throw new BacklinksSnapshotExpiredError();
      }
      if (existing.totalCount === 0 || offset >= existing.totalCount) {
        throw new BacklinksSnapshotExpiredError();
      }
    }
    const snapshotProviderId = snapshotProvider(snapshotRecord.summary);
    const effectiveProvider =
      snapshotProviderId && snapshotProviderId !== "unknown"
        ? snapshotProviderId
        : options.provider;

    const cachedHit = Boolean(!options.forceRefresh && offset === 0 && existing);
    const source = backlinksSource(project, effectiveProvider, options.paymentOptionId);
    if (!cachedHit && !source?.provider.fetchReferringDomains) {
      if (options.requirePayment || options.acceptedPayment || options.paymentOptionId) {
        throw new ActionPaymentError("payment_unavailable");
      }
      return { ok: false, reason: "no_source" };
    }

    const estimatedCostCents = cachedHit
      ? 0
      : source &&
          (options.estimateOnly ||
            options.maxCostCents !== undefined ||
            source.provider.payment ||
            source.provider.paymentFor)
        ? referringDomainsEstimate({ limit, source })
        : 0;
    const payment = await prepareBacklinksPayment(
      context,
      options,
      project,
      source,
      ["referring_domains", input, limit, offset, Boolean(options.forceRefresh)],
      [
        {
          key: "referring_domains",
          costCents: cachedHit ? 0 : estimatedCostCents,
          quantity: cachedHit && existing ? existing.rows.length : limit,
          cached: cachedHit,
          freeUntil:
            cachedHit && snapshotRecord ? snapshotRecord.expiresAt.toISOString() : undefined,
        },
      ],
    );

    if (options.estimateOnly) {
      return {
        ...backlinksPaymentEstimate(payment, project),
        cached: cachedHit,
        cachedUntil: cachedHit && snapshotRecord ? snapshotRecord.expiresAt.toISOString() : null,
        costCents: cachedHit ? 0 : estimatedCostCents,
        estimate: true,
        estimatedCostCents: cachedHit ? 0 : estimatedCostCents,
        includeSubdomains: input.includeSubdomains,
        ok: true,
        provider: source?.provider.id ?? effectiveProvider ?? "unknown",
        target: input.target,
        targetScope: input.scope,
      };
    }

    if (cachedHit && existing && snapshotRecord) {
      return {
        ...existing,
        cached: true,
        costCents: 0,
        ok: true,
        provider: source?.provider.id ?? effectiveProvider ?? "unknown",
        target: input.target,
        targetScope: input.scope,
        ...backlinksPaymentReceipt(payment),
      };
    }
    if (!source?.provider.fetchReferringDomains) {
      return { ok: false, reason: "no_source" };
    }

    assertBacklinksMaxCost(estimatedCostCents, options.maxCostCents);
    const claim = await claimReferringDomainsUpdate(snapshotRecord);
    let providerInvoked = false;
    let notDispatched = false;
    try {
      const page = await fetchReferringDomainsPage({
        ...input,
        correlationId: `backlinks-rd:${snapshotRecord.id}:${offset}:${claim.token}`,
        limit,
        maxCostCents: options.maxCostCents,
        offset,
        onNotDispatched: () => {
          notDispatched = true;
        },
        onProviderCall: () => {
          providerInvoked = true;
        },
        origin: context.origin,
        payment: payment?.child("referring_domains"),
        projectId: project.id,
        source,
      });
      const nextOffset = offset + page.rows.length;
      const mergedRows =
        offset > 0 && existing ? mergeReferringDomainRows(existing.rows, page.rows) : page.rows;
      const totalCount = Math.max(mergedRows.length, page.totalCount);
      const progressed =
        offset === 0 ? page.rows.length > 0 : mergedRows.length > (existing?.rows.length ?? 0);
      const hasMore =
        page.rows.length > 0 &&
        progressed &&
        nextOffset < totalCount &&
        nextOffset <= REFERRING_DOMAINS_MAX_OFFSET;
      const pageData: ReferringDomainsPageData = {
        fetchedAt: now.toISOString(),
        fetchedCount: mergedRows.length,
        hasMore,
        nextOffset,
        rows: mergedRows,
        totalCount,
      };
      await finishReferringDomainsUpdate(snapshotRecord, claim, pageData, page.costCents);
      await invalidateBacklinksCache({
        projectId: snapshotRecord.projectId,
        provider: source.provider.id,
        mode: snapshotMode(snapshotRecord.summary),
        target: snapshotRecord.target,
        scope: snapshotRecord.targetScope === "page" ? "page" : "site",
        includeSubdomains: snapshotRecord.includeSubdomains,
      });
      return {
        ...pageData,
        cached: false,
        costCents: page.costCents,
        ok: true,
        provider: source.provider.id,
        target: input.target,
        targetScope: input.scope,
        ...backlinksPaymentReceipt(payment),
      };
    } catch (error) {
      if (!providerInvoked || notDispatched) {
        await releaseUnsentReferringDomainsUpdate(snapshotRecord, claim);
      }
      const failure =
        paymentFailure(error) ?? (error instanceof ProviderLookupSignal ? error.outcome : null);
      if (failure) {
        return { ...failure, ...(payment?.hasAttempted ? backlinksPaymentReceipt(payment) : {}) };
      }
      if (payment?.hasAttempted) {
        return { ok: false, reason: "provider_error", ...backlinksPaymentReceipt(payment) };
      }
      throw error;
    }
  } catch (error) {
    const failure = paymentFailure(error);
    if (failure) return failure;
    throw error;
  }
}
