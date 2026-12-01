export type SiteAuditAllowance = {
  maxPages: number;
  perAudit: number;
  poolRemaining: number | null;
  poolResetsAt: string | null;
  trial: boolean;
  verification: "disabled" | "verified" | "unverified";
  verifiedMaxPages: number;
  activeAudits: number;
  concurrentAudits: number | null;
  alternatives: {
    name: string;
    maxPages: number;
    perAudit: number;
    monthlyPool: number;
  }[];
};

export function atSiteAuditConcurrencyLimit(allowance: SiteAuditAllowance | null | undefined) {
  const limit = allowance?.concurrentAudits ?? 0;
  return Boolean(allowance && limit > 0 && allowance.activeAudits >= limit);
}
export type ActiveSiteAudit = {
  id: string;
  projectId: string;
  projectName: string;
  reportId: string | null;
  state: "queued" | "running";
  kind: "audit" | "recheck";
};
