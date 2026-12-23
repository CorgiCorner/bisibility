import { type OperationPolicy, policy } from "./operation-policy-helpers";

/** All-projects summaries, stored-data freshness and the free refresh. */
export const projectDataPolicies = {
  getProjectDataSources: policy("GET", "/projects/{project_id}/data-sources", "read"),
  listProjectSummaries: policy("GET", "/me/project-summaries", "read"),
  listRankMovers: policy("GET", "/projects/{project_id}/rank-movers", "read"),
  refreshProjectData: policy("POST", "/projects/{project_id}/refresh", "write"),
} as const satisfies Record<string, OperationPolicy>;
