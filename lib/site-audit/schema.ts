import { z } from "zod";

export const siteAuditSchema = z
  .object({
    maxPages: z.number().int().min(1).max(15).default(10),
  })
  .strict();
export const siteAuditWorkerSchema = siteAuditSchema.extend({
  maxPages: z.number().int().min(1).max(100_000).default(10),
});
export const siteAuditActionSchema = siteAuditWorkerSchema.extend({
  projectId: z.string().trim().min(1).max(120),
});
export const siteAuditPagesQuery = z
  .object({
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(15),
  })
  .strict();
export type SiteAuditInput = z.input<typeof siteAuditSchema>;
export type SiteAuditIssue = SiteAuditPage["issues"][number];
export type SiteAuditPage = z.output<typeof pageSchema>;
export type SiteAuditResult = {
  version: 1;
  target: string;
  startedAt: string;
  completedAt: string;
  state: "complete" | "partial";
  stopReason: "finished" | "page_limit" | "time_limit" | "request_limit";
  limits: { maxPages: number; maxRequests: number; maxDurationMs: number; maxPageBytes: number };
  requests: number;
  pages: SiteAuditPage[];
  detailsExpiredAt?: string;
  summary: {
    pages: number;
    errors: number;
    warnings: number;
    indexable: number;
    notices?: number;
    healthScore?: number;
  };
  limitations: string[];
};
export type SavedSiteAudit = {
  id: string;
  createdAt: string;
  cached: boolean;
  result: SiteAuditResult;
  run?: {
    state: string;
    stopReason: string | null;
    discoveryLimited?: boolean;
    resumeExpired?: boolean;
    pagesCrawled: number;
    budgetPages: number;
    requests: number;
    startedAt: string | null;
    completedAt: string | null;
  };
};

export const pageSchema = z.object({
  url: z.string().max(1024),
  finalUrl: z.string().max(1024),
  status: z.number().int().min(100).max(599).nullable(),
  initialStatus: z.number().int().min(100).max(599).nullable().optional(),
  redirectHops: z.number().int().min(0).max(10).optional(),
  httpToHttps: z.boolean().optional(),
  responseTimeMs: z.number().nonnegative(),
  title: z.string().max(400).nullable(),
  description: z.string().max(400).nullable(),
  canonical: z.string().max(1024).nullable(),
  headings: z
    .array(z.object({ level: z.number().int().min(1).max(6), text: z.string().max(160) }))
    .max(10),
  h1Count: z.number().int().nonnegative(),
  indexable: z.boolean(),
  robots: z.string().max(400).nullable(),
  internalLinkCount: z.number().int().nonnegative(),
  externalLinkCount: z.number().int().nonnegative(),
  nofollowInternalLinkCount: z.number().int().nonnegative().optional(),
  internalLinks: z.array(z.string().max(1024)).max(100),
  hreflangs: z
    .array(z.object({ lang: z.string().max(32), url: z.string().max(1024) }))
    .max(30)
    .optional(),
  imageCount: z.number().int().nonnegative(),
  missingAltCount: z.number().int().nonnegative(),
  issues: z
    .array(
      z.object({
        code: z.string().max(64),
        severity: z.enum(["error", "warning", "info"]),
        message: z.string().max(400),
      }),
    )
    .max(30),
});
export const siteAuditResultSchema = z.object({
  version: z.literal(1),
  target: z.string().max(1024),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
  state: z.enum(["complete", "partial"]),
  stopReason: z.enum(["finished", "page_limit", "time_limit", "request_limit"]),
  limits: z.object({
    maxPages: z.number().int().min(1),
    maxRequests: z.number().int().min(1),
    maxDurationMs: z.number().int().min(1),
    maxPageBytes: z.literal(524288),
  }),
  requests: z.number().int().min(0),
  pages: z.array(pageSchema).max(15),
  detailsExpiredAt: z.iso.datetime().optional(),
  summary: z.object({
    pages: z.number().int().nonnegative(),
    errors: z.number().int().nonnegative(),
    warnings: z.number().int().nonnegative(),
    indexable: z.number().int().nonnegative(),
    notices: z.number().int().nonnegative().optional(),
    healthScore: z.number().int().min(0).max(100).optional(),
  }),
  limitations: z.array(z.string().max(500)).max(10),
});
