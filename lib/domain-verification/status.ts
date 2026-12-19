import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { domainVerificationEnabled } from "./feature";
import { domainApex, domainHost, hasRecentVerification } from "./model";

/**
 * Read-only verification status. It lives apart from the verification service, which can start a
 * paid overview snapshot, so status readers (billing eligibility, provider evidence recovery) do
 * not reach paid dispatch through their import graph.
 */
export async function isProjectDomainVerified(
  projectId: string,
  host: string,
  db: Prisma.TransactionClient = prisma,
) {
  if (!(await domainVerificationEnabled(db))) return false;
  let domain: string;
  try {
    domain = domainApex(host);
  } catch {
    return false;
  }
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { domain: true },
  });
  try {
    if (!project?.domain || domainApex(project.domain) !== domain) return false;
  } catch {
    return false;
  }
  const row = await db.projectDomainVerification.findUnique({
    where: { projectId_domain: { projectId, domain } },
  });
  const hostName = domainHost(host);
  return Boolean(
    row &&
      hasRecentVerification(row) &&
      (row.proofScope === "domain" || row.proofScope === `host:${hostName}`),
  );
}
