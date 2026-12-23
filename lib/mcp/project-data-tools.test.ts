import { REFRESHABLE_SOURCES } from "@/lib/data-sources/model";
import { expect, it, vi } from "vitest";
import { getMcpToolDefinitions } from "./definitions";
import { dispatchProjectDataTool } from "./project-data-tools";
import { mcpToolRestCall } from "./tools";

vi.mock("server-only", () => ({}));

const report_id = "agr_a00000000000000000000000";
const project_id = "prj_a00000000000000000000000";

it("reads summaries for the whole account, page by page", () => {
  expect(mcpToolRestCall("list_project_summaries", {})).toEqual({
    method: "GET",
    path: "/me/project-summaries",
  });
  expect(mcpToolRestCall("list_project_summaries", { cursor: "a+b", limit: 2 })).toEqual({
    method: "GET",
    path: "/me/project-summaries?limit=2&cursor=a%2Bb",
  });
});

it("refreshes the free sources of one project", () => {
  const refresh = {
    method: "POST",
    path: `/projects/${project_id}/refresh`,
    projectId: project_id,
  };
  expect(mcpToolRestCall("refresh_project_data", { project_id })).toEqual({
    ...refresh,
    body: {},
  });
  expect(mcpToolRestCall("refresh_project_data", { project_id, sources: ["analytics"] })).toEqual({
    ...refresh,
    body: { sources: ["analytics"] },
  });
});

it("offers exactly the sources that cannot create a charge", () => {
  const refresh = getMcpToolDefinitions().find(({ name }) => name === "refresh_project_data");
  expect(refresh?.annotations.readOnlyHint).toBe(false);
  expect(refresh?.inputSchema.properties).toMatchObject({
    sources: { items: { enum: [...REFRESHABLE_SOURCES] } },
  });
  expect(dispatchProjectDataTool("listProjects", {})).toBeUndefined();
});

it.each([
  ["get_project_overview", {}, "/overview"],
  [
    "get_project_overview",
    { range: "90d", device: "mobile", tag: "a b" },
    "/overview?range=90d&device=mobile&tag=a+b",
  ],
  ["list_rank_movers", {}, "/rank-movers"],
  [
    "list_rank_movers",
    { period: "28", device: "desktop", location_key: "PL@pl", limit: 5 },
    "/rank-movers?period=28&device=desktop&location_key=PL%40pl&limit=5",
  ],
  ["get_site_audit_run", { report_id }, `/site-audits/${report_id}/run`],
] as const)("reads %s with %j", (name, input, path) => {
  expect(mcpToolRestCall(name, { project_id, ...input })).toEqual({
    method: "GET",
    path: `/projects/${project_id}${path}`,
    projectId: project_id,
  });
});

it("cancels one audit without sending its identifiers in the body", () => {
  expect(mcpToolRestCall("cancel_site_audit_run", { project_id, report_id })).toEqual({
    body: {},
    method: "POST",
    path: `/projects/${project_id}/site-audits/${report_id}/cancel`,
    projectId: project_id,
  });
});
