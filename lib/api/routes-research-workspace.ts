import type { ApiContext } from "./context";

export function researchWorkspaceRoute(ctx: ApiContext) {
  const [first, projectId, resource] = ctx.path;
  if (first !== "projects" || !projectId) return null;
  if (resource === "assistant")
    return import("./assistant").then((routes) => routes.assistantRoute(ctx));
  if (resource === "model-playground")
    return import("./model-playground").then((routes) => routes.modelPlaygroundRoute(ctx));
  if (resource === "prompt-tracker" || resource === "prompt-research") {
    return import("./ai-tracking").then((routes) => routes.promptTrackerRoute(ctx));
  }
  if (["context", "agent-reports"].includes(resource ?? "")) {
    return import("./routes-agent-workspace").then((routes) =>
      routes.routesAgentWorkspaceRoute(ctx),
    );
  }
  if (resource === "site-audits") {
    return import("./site-audits").then((routes) => routes.siteAuditsRoute(ctx));
  }
  if (resource === "ai-catalog" && ctx.method === "GET" && ctx.path.length === 3)
    return import("./ai-research").then((routes) => routes.getAiCatalog(ctx, projectId));
  if (ctx.method === "POST" && ctx.path.length === 3) {
    if (resource === "brand-visibility")
      return import("./ai-research").then((routes) => routes.postAiVisibility(ctx, projectId));
    if (resource === "prompt-explorer")
      return import("./ai-research").then((routes) => routes.postPromptExplorer(ctx, projectId));
  }
  return null;
}
