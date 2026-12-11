"use server";

import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { isProjectReadOnly } from "@/lib/deployment/project-write-mode";
import { readDomainVerification, verificationResource } from "@/lib/domain-verification/service";
import { getBacklinksPageContext } from "@/lib/queries/backlinks";
import { getDomainOverviewPageContext } from "@/lib/queries/domain-overview";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { readSiteAuditAllowance } from "@/lib/site-audit/budget-extension";
import { siteAuditWorkerAvailable } from "@/lib/site-audit/worker-config";
import { z } from "zod";
import { getActionActor, parseActionInput, requireProjectScope } from "./_shared";

const quickContextSchema = z.object({ projectId: z.string().trim().min(1).max(120) });

async function readQuickProject(input: unknown) {
  const { projectId } = parseActionInput(quickContextSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return { actor, project };
}

export async function readQuickSiteAuditContextAction(input: unknown) {
  const { actor, project } = await readQuickProject(input);
  const role = getProjectRole(actor, project.id);
  const workerEnabled = await siteAuditWorkerAvailable();
  const canRun =
    canProjectAction(role, "create", "project") &&
    !isProjectReadOnly(project.writeMode) &&
    trackedProjectDomain(project.domain) !== null;
  const allowance = workerEnabled && canRun ? await readSiteAuditAllowance(project.id) : null;
  const canVerify =
    allowance?.verification === "unverified" && canProjectAction(role, "manage", "project");
  const verification = canVerify
    ? verificationResource(await readDomainVerification(project.id, actor))
    : null;

  return {
    allowance,
    canRun,
    domain: project.domain ?? "",
    maxPages: allowance?.maxPages ?? 15,
    verification,
    workerEnabled,
  };
}

export async function readQuickDomainOverviewContextAction(input: unknown) {
  const { project } = await readQuickProject(input);
  return getDomainOverviewPageContext(project.publicId);
}

export async function readQuickBacklinksContextAction(input: unknown) {
  const { project } = await readQuickProject(input);
  return getBacklinksPageContext(project.publicId);
}

export type QuickSiteAuditContext = Awaited<ReturnType<typeof readQuickSiteAuditContextAction>>;
export type QuickDomainOverviewContext = Awaited<
  ReturnType<typeof readQuickDomainOverviewContextAction>
>;
export type QuickBacklinksContext = Awaited<ReturnType<typeof readQuickBacklinksContextAction>>;
