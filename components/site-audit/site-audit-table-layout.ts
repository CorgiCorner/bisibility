import type { CapacityFailure } from "@/lib/capacity/action";
import type { verificationResource } from "@/lib/domain-verification/service";
import type { CoreWebVitalsCardModel, PageVitalsActionResult } from "@/lib/pagespeed/view";
import type { ActiveSiteAudit, SiteAuditAllowance } from "@/lib/site-audit/allowance";
import type { SiteAuditRule, SiteAuditSeverity } from "@/lib/site-audit/issue-overview";
import type { SavedSiteAudit, SiteAuditInput } from "@/lib/site-audit/schema";
import type { HealthTrendPoint } from "./SiteAuditHealthTrend";
import type { SiteAuditIssueActions } from "./SiteAuditIssues";
import type { SiteAuditScheduleMeta } from "./SiteAuditMetaBar";
import type { SiteAuditPagesAction } from "./SiteAuditPages";

/**
 * Shared column geometry for observed and pending audit pages. URL and HTTP bases fit the
 * narrowest card (about 270px) without a swipe; wider tables grow URL first, then Issues.
 */
export const siteAuditTableLayout = {
  url: { size: 184, minSize: 160, meta: { flex: 4 } },
  status: { size: 85, minSize: 80 },
  indexable: { size: 110, minSize: 100 },
  links: { size: 160, minSize: 150 },
  issues: { size: 350, minSize: 250, meta: { flex: 1 } },
};

export type SiteAuditWorkspaceProps = {
  domain: string;
  projectId: string;
  canRun: boolean;
  workerEnabled?: boolean;
  maxPages?: number;
  allowance?: SiteAuditAllowance | null;
  allowanceAction?: (input: { projectId: string }) => Promise<SiteAuditAllowance | null>;
  activeAuditsAction?: (input: { projectId: string }) => Promise<ActiveSiteAudit[]>;
  verification?: {
    initial: ReturnType<typeof verificationResource>;
    gscInstallHref?: string | null;
    providersHref?: string;
  };
  initial: SavedSiteAudit | null;
  history: { id: string; title: string; createdAt: string }[];
  healthTrend?: readonly HealthTrendPoint[];
  initialIssue?: SiteAuditRule;
  initialSeverity?: "all" | SiteAuditSeverity;
  initialTab?: "issues" | "pages" | "history";
  runAction: (
    input: SiteAuditInput & { projectId: string },
  ) => Promise<SavedSiteAudit | CapacityFailure>;
  readAction: (input: { projectId: string; reportId: string }) => Promise<SavedSiteAudit | null>;
  progressAction?: (input: {
    projectId: string;
    reportId: string;
  }) => Promise<NonNullable<SavedSiteAudit["run"]> | null>;
  issueActions?: SiteAuditIssueActions;
  cancelAction?: (input: { projectId: string; reportId: string }) => Promise<unknown>;
  resumeAction?: (input: { projectId: string; reportId: string }) => Promise<unknown>;
  pagesAction?: SiteAuditPagesAction;
  schedule?: SiteAuditScheduleMeta | null;
  vitals?: {
    checkAction: (input: { projectId: string }) => Promise<PageVitalsActionResult>;
    model: CoreWebVitalsCardModel;
  };
};
