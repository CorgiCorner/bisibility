import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { SiteAuditAllowance } from "@/lib/site-audit/allowance";
import type { CrawlBudgetResolution, CrawlClaim } from "@/lib/site-audit/run-contract";
import { matchesAuditTarget } from "@/lib/site-audit/target";

export { assertOperationAccess as assertSiteAuditOperationAccess } from "@/lib/operations/access-extension";

export function readSelfHostSiteAuditMaxPages() {
  const raw = process.env.SELF_HOST_SITE_AUDIT_MAX_PAGES?.trim();
  if (!raw) return 500;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) return 500;
  return Math.max(15, Math.min(20_000, parsed));
}

export async function resolveSiteAuditBudget(
  input: {
    projectId: string;
    target: string;
    requestedPages: number;
    resuming?: boolean;
    runId?: string;
  },
  _tx?: Prisma.TransactionClient,
): Promise<CrawlBudgetResolution> {
  return {
    maxPages: Math.min(input.requestedPages, readSelfHostSiteAuditMaxPages()),
    stopReason: "page_budget",
    priority: 0,
  };
}

export async function readSiteAuditPageLimit(_projectId: string) {
  return readSelfHostSiteAuditMaxPages();
}

export async function readSiteAuditAllowance(
  _projectId: string,
): Promise<SiteAuditAllowance | null> {
  return null;
}

export async function hostedSiteAuditBudgetEnabled() {
  return false;
}

export async function lockSiteAuditAdmission(_tx: Prisma.TransactionClient, _projectId: string) {}

export async function assertSiteAuditTransferCapacity(
  _tx: Prisma.TransactionClient,
  _projectId: string,
  _ownerId: string,
) {}

export async function rememberSiteAuditBudget(_tx: Prisma.TransactionClient, _runId: string) {}

export async function settleSiteAuditCrawl(_tx: Prisma.TransactionClient, _runId: string) {}

export async function expireSiteAuditCrawl(_tx: Prisma.TransactionClient, _runId: string) {}

export async function readAdmittedCrawlBudget(claim: CrawlClaim): Promise<CrawlBudgetResolution> {
  const project = await prisma.project.findUnique({
    where: { id: claim.projectId },
    select: { domain: true },
  });
  if (!matchesAuditTarget(project?.domain ?? null, claim.target))
    return { maxPages: claim.pagesCrawled, priority: claim.priority, stopReason: "error" };
  return { maxPages: claim.budgetPages, priority: claim.priority, stopReason: "page_budget" };
}
