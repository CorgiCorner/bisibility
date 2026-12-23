import type { SdkOperationExtensions } from "./openapi-sdk-operations";

const noLegacy = { go: [], python: [], ts: [] };

function operation(
  group: string,
  method: string,
  idempotency: "none" | "optional" = "none",
): SdkOperationExtensions {
  return {
    "x-bisibility-idempotency": idempotency,
    "x-bisibility-pagination": { style: "none" },
    "x-bisibility-sdk": { group, legacy: noLegacy, method },
  };
}

/** All-projects data, source refresh and the controls of a running site audit. */
export const sdkWave6Operations: Record<string, SdkOperationExtensions> = {
  cancelSiteAuditRun: operation("siteAudits.runs", "cancel"),
  getProjectDataSources: operation("projects.dataSources", "get"),
  getSiteAuditRun: operation("siteAudits.runs", "get"),
  listProjectSummaries: {
    ...operation("projectSummaries", "list"),
    "x-bisibility-pagination": {
      items: "data",
      max_limit: 50,
      next: "meta.next_cursor",
      style: "cursor",
    },
  },
  listRankMovers: operation("keywords.movers", "list"),
  listSiteAuditPages: operation("siteAudits.runs", "pages"),
  refreshProjectData: operation("projects", "refresh", "optional"),
  resumeSiteAuditRun: operation("siteAudits.runs", "resume"),
};

export const sdkWave6ReadyOperationIds = Object.keys(sdkWave6Operations);
