import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { readAdmittedCrawlBudget, settleSiteAuditCrawl } from "./budget-extension";
import type { AuditTransport } from "./fetch";
import { siteAuditNetworkTransport } from "./origin-window";
import { createCrawlStore } from "./pages-store";
import { checkSiteAuditFinding } from "./recheck";
import { SITE_AUDIT_RECHECK_KIND, siteAuditRecheckSpec } from "./recheck-contract";
import type { CrawlProgress, CrawlState, CrawlStopReason } from "./run-contract";

export async function runSiteAuditRecheck(
  input: { runId: string; generation: number },
  signal?: AbortSignal,
  transport?: AuditTransport,
): Promise<CrawlProgress> {
  const store = createCrawlStore(prisma, input.generation);
  const claim = await store.claim(input.runId);
  if (!("token" in claim)) return claim;
  try {
    const row = await prisma.agentReport.findFirstOrThrow({
      where: { kind: SITE_AUDIT_RECHECK_KIND, siteAuditRun: { id: claim.id } },
      select: { id: true, provenance: true },
    });
    const plan = siteAuditRecheckSpec.parse((row.provenance as { recheck?: unknown })?.recheck);
    const resolution = await readAdmittedCrawlBudget(claim);
    await store.limit(claim, resolution);
    if (resolution.maxPages < claim.requestedPages)
      return store.finish(claim, resolution.stopReason, 0);
    const { pages, requests, ...result } = await checkSiteAuditFinding(
      {
        projectDomain: claim.target,
        rule: plan.issue,
        finding: {
          page: { url: plan.pageUrl, finalUrl: plan.finalUrl },
          brokenLinks: plan.brokenLinks,
        },
      },
      transport ?? siteAuditNetworkTransport(prisma, claim.projectId),
      {
        signal,
        hasLease: async () =>
          Boolean(
            await prisma.siteAuditRun.findFirst({
              where: {
                id: claim.id,
                state: "running",
                leaseToken: claim.token,
                leaseExpiresAt: { gt: new Date() },
              },
              select: { id: true },
            }),
          ),
      },
    );
    signal?.throwIfAborted();
    return await prisma.$transaction(async (tx) => {
      const now = new Date();
      const updated = await tx.siteAuditRun.updateMany({
        where: {
          id: claim.id,
          state: "running",
          leaseToken: claim.token,
          leaseExpiresAt: { gt: now },
        },
        data: {
          state: "complete",
          stopReason: "finished",
          pagesCrawled: pages,
          requests,
          completedAt: now,
          lastHeartbeatAt: now,
          leaseToken: null,
          leaseExpiresAt: null,
        },
      });
      if (!updated.count) {
        const current = await tx.siteAuditRun.findUniqueOrThrow({ where: { id: claim.id } });
        return {
          state: current.state as CrawlState,
          pagesCrawled: current.pagesCrawled,
          stopReason: current.stopReason as CrawlStopReason | null,
        };
      }
      await tx.agentReport.update({
        where: { id: row.id },
        data: { body: result satisfies Prisma.InputJsonObject },
      });
      await settleSiteAuditCrawl(tx, claim.id);
      return { state: "complete", pagesCrawled: pages, stopReason: "finished" };
    });
  } catch (error) {
    try {
      await store.release(claim);
    } catch (releaseError) {
      throw new AggregateError(
        [error, releaseError],
        "Site audit recheck and lease release failed.",
      );
    }
    throw error;
  }
}
