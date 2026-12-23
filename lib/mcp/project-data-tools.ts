import { operationPath } from "./operation-path";
import type { RestCall } from "./rest-call";
import { body, query } from "./tool-arguments";
import type { JsonObject } from "./types";

/** Reads of one project that take no body, with the query arguments each one accepts. */
const projectReads = {
  getProjectOverview: ["range", "device", "tag"],
  getSiteAuditRun: [],
  listRankMovers: ["period", "device", "location_key", "limit"],
} as const;

function projectOf(input: JsonObject) {
  return typeof input.project_id === "string" ? input.project_id : undefined;
}

export function dispatchProjectDataTool(name: string, input: JsonObject): RestCall | undefined {
  if (name === "listProjectSummaries")
    return {
      method: "GET",
      path: `${operationPath("listProjectSummaries", input)}${query(input, ["limit", "cursor"])}`,
    };
  if (name === "refreshProjectData")
    return {
      body: body(input, []),
      method: "POST",
      path: operationPath("refreshProjectData", input),
      projectId: projectOf(input),
    };
  if (name === "cancelSiteAuditRun")
    return {
      body: {},
      method: "POST",
      path: operationPath("cancelSiteAuditRun", input),
      projectId: projectOf(input),
    };
  if (Object.hasOwn(projectReads, name)) {
    const operation = name as keyof typeof projectReads;
    return {
      method: "GET",
      path: `${operationPath(operation, input)}${query(input, [...projectReads[operation]])}`,
      projectId: projectOf(input),
    };
  }
}
