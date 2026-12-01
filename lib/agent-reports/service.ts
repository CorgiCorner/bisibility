import "server-only";

import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id-resources";
import { assertProjectWritable } from "@/lib/deployment/project-write-mode";
import { type AgentReport, Prisma } from "@/lib/generated/prisma/client";
import { expiredSiteAuditDetailsAt, isSiteAuditSummaryExpired } from "@/lib/site-audit/retention";
import {
  type AgentReportInput,
  type AgentReportResource,
  type AgentReportSummary,
  agentReportIdSchema,
  agentReportListSchema,
  agentReportSchema,
  type ReportJson,
  storedAgentReportSchema,
} from "./model";

function resource(
  row: AgentReport & {
    siteAuditRetention?: { detailsUntil: Date | null; detailsPurgedAt: Date | null } | null;
  },
): AgentReportResource {
  const { body, provenance, kind, title } = storedAgentReportSchema.parse({
    body: row.body,
    provenance: row.provenance,
    kind: row.kind,
    title: row.title,
  });
  const expired = expiredSiteAuditDetailsAt(row.siteAuditRetention);
  const retainedBody =
    expired && kind === "site_audit"
      ? { ...body, pages: [], detailsExpiredAt: expired.toISOString() }
      : expired && kind === "site_audit_recheck"
        ? { ...body, targets: [] }
        : body;
  if (expired && kind === "site_audit_recheck") {
    delete retainedBody.observedStatus;
    delete provenance.recheck;
  }
  return {
    id: row.publicId,
    body: retainedBody,
    provenance,
    kind,
    title,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createAgentReport(
  input: AgentReportInput & {
    projectId: string;
    actorId?: string | null;
    cacheReuseUntil?: Date;
    requestId?: string;
    siteAuditRetention?: Prisma.SiteAuditRetentionCreateWithoutReportInput;
  },
) {
  const { projectId, actorId, cacheReuseUntil, requestId, siteAuditRetention, ...payload } = input;
  const data = agentReportSchema.parse(payload);
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { id: true, writeMode: true },
  });
  assertProjectWritable(project);
  const publicId = requestId
    ? `agr_a${createHash("sha256")
        .update(JSON.stringify([projectId, actorId, data.kind, requestId]))
        .digest("hex")
        .slice(0, 23)}`
    : makePublicId("agr");
  const row = {
    ...data,
    ...(cacheReuseUntil ? { cacheReuseUntil } : {}),
    ...(siteAuditRetention ? { siteAuditRetention: { create: siteAuditRetention } } : {}),
    projectId,
    publicId,
    createdById: actorId ?? null,
  };
  if (!requestId) return resource(await prisma.agentReport.create({ data: row }));
  try {
    return resource(
      await prisma.agentReport.upsert({ where: { publicId }, create: row, update: {} }),
    );
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002")
      throw error;
    const existing = await prisma.agentReport.findFirst({
      where: { publicId, projectId, createdById: actorId ?? null, kind: data.kind },
    });
    if (!existing) throw error;
    return resource(existing);
  }
}

export async function listAgentReports(input: {
  projectId: string;
  kind?: string;
  limit?: number;
  before?: string;
}): Promise<AgentReportSummary[]> {
  const { kind, limit, before } = agentReportListSchema.parse(input);
  const rows = await prisma.agentReport.findMany({
    where: {
      projectId: input.projectId,
      ...(kind ? { kind } : {}),
      ...retainedReportSummaryFilter(),
      ...(before ? { createdAt: { lt: new Date(before) } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { publicId: "desc" }],
    take: limit,
    select: { publicId: true, kind: true, title: true, createdAt: true },
  });
  return rows.map((row) => ({
    id: row.publicId,
    kind: row.kind,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function getAgentReportRecord(input: { projectId: string; reportId: string }) {
  const publicId = agentReportIdSchema.parse(input.reportId);
  const row = await prisma.agentReport.findFirst({
    where: { projectId: input.projectId, publicId },
    include: { siteAuditRetention: true },
  });
  if (!row || isSiteAuditSummaryExpired(row.siteAuditRetention)) return null;
  const report = resource(row);
  if (report.kind === "prompt_explorer" && report.provenance.source === "model_playground") {
    const linked = await prisma.modelPlaygroundRun.findFirst({
      where: { projectId: input.projectId, reportId: row.id },
      select: { id: true },
    });
    if (linked) report.modelPlaygroundRunId = linked.id;
  }
  return { report, actorId: row.createdById };
}

export async function getAgentReport(input: { projectId: string; reportId: string }) {
  const report = (await getAgentReportRecord(input))?.report;
  if (!report) return null;
  const { modelPlaygroundRunId: _nativeLink, ...resource } = report;
  return resource;
}

export function findAgentReport(input: { projectId: string; publicId: string }) {
  return getAgentReport({ projectId: input.projectId, reportId: input.publicId });
}

function retainedReportSummaryFilter(): Prisma.AgentReportWhereInput {
  return {
    OR: [
      { siteAuditRetention: null },
      { siteAuditRetention: { summaryUntil: null } },
      { siteAuditRetention: { summaryUntil: { gt: new Date() } } },
    ],
  };
}

// An expired report can still be the boundary of a previously issued page.
export async function findAgentReportCursor(projectId: string, reportId: string) {
  const row = await prisma.agentReport.findFirst({
    where: { projectId, publicId: agentReportIdSchema.parse(reportId) },
    select: { publicId: true, kind: true, createdAt: true },
  });
  return row && { id: row.publicId, kind: row.kind, createdAt: row.createdAt.toISOString() };
}

export async function listAgentReportPage(input: {
  projectId: string;
  kind?: string;
  limit?: number;
  after?: { id: string; createdAt: string };
}) {
  const { kind, limit } = agentReportListSchema.parse(input);
  const rows = await prisma.agentReport.findMany({
    where: {
      projectId: input.projectId,
      ...(kind ? { kind } : {}),
      ...retainedReportSummaryFilter(),
      ...(input.after
        ? {
            AND: {
              OR: [
                { createdAt: { lt: new Date(input.after.createdAt) } },
                { createdAt: new Date(input.after.createdAt), publicId: { lt: input.after.id } },
              ],
            },
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { publicId: "desc" }],
    take: limit + 1,
    select: { publicId: true, kind: true, title: true, createdAt: true },
  });
  return {
    hasMore: rows.length > limit,
    reports: rows.slice(0, limit).map((row) => ({
      id: row.publicId,
      kind: row.kind,
      title: row.title,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export async function replaceChallengeReportBody(input: {
  body: Record<string, ReportJson>;
  expectedBody: Record<string, ReportJson>;
  projectId: string;
  provenance: Record<string, ReportJson>;
  reportId: string;
}) {
  const publicId = agentReportIdSchema.parse(input.reportId);
  const project = await prisma.project.findUniqueOrThrow({
    select: { writeMode: true },
    where: { id: input.projectId },
  });
  assertProjectWritable(project);
  const updated = await prisma.agentReport.updateMany({
    data: { body: input.body, provenance: input.provenance },
    where: {
      body: { equals: input.expectedBody },
      kind: "challenge_report",
      projectId: input.projectId,
      publicId,
    },
  });
  if (updated.count !== 1) return null;
  return getAgentReport({ projectId: input.projectId, reportId: publicId });
}
