import "server-only";
import { listTriggeredAlertViews } from "@/lib/api/alert-list";
import { triggeredAlertApiResources } from "@/lib/api/alert-resources";
import { type AppTokenPrincipal, principalScopes } from "@/lib/api/app-principal";
import { snakeizeKeys } from "@/lib/api/surface";
import { prisma } from "@/lib/db/prisma";
import { AssistantRequestError, assistantProject } from "./access";
import type { AppScreen } from "./app-schemas";
import { dispatchBoundRestCall } from "./tool-dispatch";
import { safeAssistantToolResult } from "./tool-results";

/** Words the tool discovery matches, so the tools of the screen are offered first. */
export const APP_SCREEN_TOPICS: Record<AppScreen["type"], string> = {
  alert: "alert",
  domain: "domain",
  keyword: "keyword rank",
  site_audit: "site audit",
};

/** Refuses an object of another project before the question is stored. */
export async function assertAppScreen(
  project: { id: string; publicId: string },
  screen: AppScreen,
) {
  const { id: publicId, type } = screen;
  const select = { id: true } as const;
  const found =
    type === "domain"
      ? publicId === project.publicId
      : type === "keyword"
        ? await prisma.keyword.findFirst({ select, where: { projectId: project.id, publicId } })
        : type === "site_audit"
          ? await prisma.agentReport.findFirst({
              select,
              where: { projectId: project.id, publicId },
            })
          : await prisma.triggeredAlert.findFirst({
              select,
              where: { publicId, rule: { projectId: project.id } },
            });
  if (!found) throw new AssistantRequestError("permission_denied", 404);
}

async function readAlert(principal: AppTokenPrincipal, projectPublicId: string, id: string) {
  const project = await assistantProject(projectPublicId, principal.userId);
  if (!(await principalScopes(principal, project.role))) return null;
  const view = (await listTriggeredAlertViews(project.id)).filter((alert) => alert.id === id);
  const [resource] = await triggeredAlertApiResources(view);
  return resource ? safeAssistantToolResult(snakeizeKeys(resource)) : null;
}

/**
 * Reads the object when the question is answered, through the same permission checks as an API
 * request of this person. The result is data for the prompt, bounded and stripped of markup.
 */
export async function readAppScreen(
  principal: AppTokenPrincipal,
  projectPublicId: string,
  screen: AppScreen,
  runId: string,
) {
  const id = encodeURIComponent(screen.id);
  const paths: Record<Exclude<AppScreen["type"], "alert">, string> = {
    domain: `/projects/${projectPublicId}`,
    keyword: `/keywords/${id}`,
    site_audit: `/projects/${projectPublicId}/site-audits/${id}`,
  };
  try {
    if (screen.type === "alert") {
      const data = await readAlert(principal, projectPublicId, screen.id);
      return { ...screen, data: data ?? { summary: "Not available." } };
    }
    const result = await dispatchBoundRestCall(
      { method: "GET", path: paths[screen.type] },
      principal,
      projectPublicId,
      `screen:${runId}`,
    );
    return { ...screen, data: result.ok ? result.payload : { summary: "Not available." } };
  } catch {
    // The question stands without the screen; the tools can still read the object.
    return { ...screen, data: { summary: "Not available." } };
  }
}
