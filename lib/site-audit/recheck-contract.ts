import { z } from "zod";
import { siteAuditRule } from "./issue-overview";

export const SITE_AUDIT_RECHECK_KIND = "site_audit_recheck";
export const MAX_RECHECK_TARGETS = 10;
const auditUrl = z.string().min(1).max(1024);
const httpStatus = z.number().int().min(100).max(599);

export const siteAuditRecheckInput = z.object({
  reportId: z.string().min(1).max(120),
  expectedAt: z.iso.datetime(),
  issue: siteAuditRule,
  pageUrl: auditUrl,
});

export type SiteAuditRecheckInput = z.infer<typeof siteAuditRecheckInput>;

export const siteAuditRecheckSpec = siteAuditRecheckInput.extend({
  finalUrl: auditUrl,
  brokenLinks: z
    .array(z.object({ url: auditUrl, status: httpStatus }))
    .max(MAX_RECHECK_TARGETS + 1),
});

export type SiteAuditRecheckSpec = z.infer<typeof siteAuditRecheckSpec>;

export const siteAuditRecheckResult = z.object({
  state: z.enum(["fixed", "present", "not_checked"]),
  checkedAt: z.iso.datetime(),
  observedStatus: httpStatus.nullable(),
  targets: z
    .array(z.object({ url: auditUrl, status: httpStatus.nullable() }))
    .max(MAX_RECHECK_TARGETS),
});

export type SiteAuditRecheckResult = z.infer<typeof siteAuditRecheckResult>;
export type SiteAuditRecheckProgress = {
  state: "queued" | "running" | "resolved" | "not_checked";
  result?: SiteAuditRecheckResult;
};
