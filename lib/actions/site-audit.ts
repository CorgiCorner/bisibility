"use server";
import { withAchievementUse } from "@/lib/achievements/record-use";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { canProjectAction } from "@/lib/auth/capabilities";
import { withCapacityFailure } from "@/lib/capacity/action";
import { captureProjectWork } from "@/lib/challenge-report/capture-project-work";
import { prisma } from "@/lib/db/prisma";
import { assertProjectWritable } from "@/lib/deployment/project-write-mode";
import type { ActiveSiteAudit } from "@/lib/site-audit/allowance";
import { readSiteAuditAllowance } from "@/lib/site-audit/budget-extension";
import {
  readSiteAuditIssueOverview,
  readSiteAuditIssuePages,
} from "@/lib/site-audit/issue-evidence";
import { siteAuditRule } from "@/lib/site-audit/issue-overview";
import {
  SITE_AUDIT_RECHECK_KIND,
  siteAuditRecheckInput,
  siteAuditRecheckSpec,
} from "@/lib/site-audit/recheck-contract";
import { readSiteAuditRecheck, startSiteAuditRecheck } from "@/lib/site-audit/recheck-store";
import {
  cancelSiteAuditRun,
  listSiteAuditRunPageSlice,
  listSiteAuditRunPages,
  readSiteAuditRun,
  resumeSiteAuditRun,
} from "@/lib/site-audit/runs";
import { siteAuditActionSchema, siteAuditPagesQuery } from "@/lib/site-audit/schema";
import { listSiteAudits, readSiteAudit, runSiteAudit } from "@/lib/site-audit/service";
import { z } from "zod";
import { getActionActor, parseActionInput, requireProjectScope } from "./_shared";

const historySchema = z.object({ projectId: z.string().min(1).max(120) });
const readSchema = historySchema.extend({ reportId: z.string().min(1).max(120) });
const pagesSchema = readSchema.extend(siteAuditPagesQuery.shape).strict();
const pageSliceSchema = readSchema
  .extend({
    after: z.number().int().min(0).max(100_000),
    onlyWithIssues: z.boolean().optional(),
    urlQuery: z.string().trim().max(400).optional(),
  })
  .strict();
const evidenceSchema = readSchema.extend({ expectedAt: z.iso.datetime() }).strict();
const issuePagesSchema = evidenceSchema
  .extend({
    issue: siteAuditRule,
    after: z.number().int().min(0).max(100_000),
    urlQuery: z.string().trim().max(400).optional(),
  })
  .strict();
const recheckSchema = historySchema.extend(siteAuditRecheckInput.shape).strict();

export async function runSiteAuditAction(input: unknown) {
  const { projectId, ...options } = parseActionInput(siteAuditActionSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", projectId, { type: "project" });
  return withCapacityFailure(async () => {
    const result = await withAchievementUse(actor.id, "runSiteAudit", false, () =>
      runSiteAudit({ actor, actorId: actor.id, project, newAudit: true }, options),
    );
    if (!result.cached) {
      recordAppAction(actor);
      captureProjectWork(actor.id, project.id);
    }
    return result;
  });
}
export async function listSiteAuditsAction(input: unknown) {
  const { projectId } = parseActionInput(historySchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return listSiteAudits(project.id);
}
export async function readSiteAuditAction(input: unknown) {
  const { projectId, reportId } = parseActionInput(readSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return withAchievementUse(actor.id, "getSiteAudit", false, () =>
    readSiteAudit(project.id, reportId),
  );
}
export async function readSiteAuditProgressAction(input: unknown) {
  const { projectId, reportId } = parseActionInput(readSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return readSiteAuditRun(project.id, reportId);
}
export async function readSiteAuditAllowanceAction(input: unknown) {
  const { projectId } = parseActionInput(historySchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", projectId, { type: "project" });
  return readSiteAuditAllowance(project.id);
}
export async function listActiveSiteAuditsAction(input: unknown): Promise<ActiveSiteAudit[]> {
  const { projectId } = parseActionInput(historySchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  const visible = (actor.memberships ?? [])
    .filter(({ role }) => canProjectAction(role, "read", "project"))
    .map(({ projectId }) => projectId);
  const runs = await prisma.siteAuditRun.findMany({
    where: {
      state: { in: ["queued", "running"] },
      project: { ownerId: project.ownerId, id: { in: visible } },
    },
    select: {
      publicId: true,
      state: true,
      project: { select: { publicId: true, name: true } },
      report: { select: { kind: true, provenance: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
  });
  return runs.map((run) => {
    const recheck = run.report.kind === SITE_AUDIT_RECHECK_KIND;
    const spec = recheck
      ? siteAuditRecheckSpec.safeParse((run.report.provenance as { recheck?: unknown })?.recheck)
      : null;
    return {
      id: run.publicId,
      projectId: run.project.publicId,
      projectName: run.project.name,
      reportId: recheck ? (spec?.data?.reportId ?? null) : run.publicId,
      state: run.state === "queued" ? "queued" : "running",
      kind: recheck ? "recheck" : "audit",
    };
  });
}
export async function readSiteAuditIssueOverviewAction(input: unknown) {
  const { projectId, reportId, expectedAt } = parseActionInput(evidenceSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return readSiteAuditIssueOverview(project.id, reportId, expectedAt);
}
export async function listSiteAuditIssuePagesAction(input: unknown) {
  const { projectId, reportId, expectedAt, issue, after, urlQuery } = parseActionInput(
    issuePagesSchema,
    input,
  );
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return readSiteAuditIssuePages({
    projectId: project.id,
    publicId: reportId,
    expectedAt,
    issue,
    after,
    ...(urlQuery ? { urlQuery } : {}),
  });
}
export async function readSiteAuditRecheckAction(input: unknown) {
  const { projectId, ...request } = parseActionInput(recheckSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return readSiteAuditRecheck(project.id, request);
}

export async function startSiteAuditRecheckAction(input: unknown) {
  const { projectId, ...request } = parseActionInput(recheckSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", projectId, { type: "project" });
  return withCapacityFailure(async () => {
    const result = await startSiteAuditRecheck(project, actor.id, request);
    if (result) recordAppAction(actor);
    return result;
  });
}
export async function cancelSiteAuditAction(input: unknown) {
  const { projectId, reportId } = parseActionInput(readSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", projectId, { type: "project" });
  const result = await cancelSiteAuditRun(project.id, reportId, { actorId: actor.id });
  recordAppAction(actor);
  return result;
}
export async function resumeSiteAuditAction(input: unknown) {
  const { projectId, reportId } = parseActionInput(readSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", projectId, { type: "project" });
  assertProjectWritable(project);
  return withCapacityFailure(async () => {
    const result = await resumeSiteAuditRun(project.id, reportId, { actorId: actor.id });
    recordAppAction(actor);
    return result;
  });
}
export async function listSiteAuditPagesAction(input: unknown) {
  const { projectId, reportId, offset, limit } = parseActionInput(pagesSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return listSiteAuditRunPages(project.id, reportId, offset, limit);
}

export async function listSiteAuditPageSliceAction(input: unknown) {
  const { projectId, reportId, after, onlyWithIssues, urlQuery } = parseActionInput(
    pageSliceSchema,
    input,
  );
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return listSiteAuditRunPageSlice(project.id, reportId, after, {
    ...(onlyWithIssues ? { onlyWithIssues } : {}),
    ...(urlQuery ? { urlQuery } : {}),
  });
}
