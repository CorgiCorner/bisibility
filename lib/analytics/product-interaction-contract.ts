export const PRODUCT_MODULES = [
  "dashboard",
  "getting-started",
  "rank-tracker",
  "search-console",
  "keyword-research",
  "domain-overview",
  "backlinks",
  "competitors",
  "ai-tracking",
  "ai-visibility",
  "prompt-explorer",
  "site-audit",
  "project-context",
  "agent-reports",
  "alerts",
  "runs",
  "markets",
  "integrations",
  "settings",
  "install",
  "annotations",
  "pages",
  "timeline",
] as const;

export const MARKETING_CTA_PAGES = [
  "ai-tracking",
  "ai-research",
  "ai-search",
  "project-context",
  "agent-reports",
  "site-audit",
  "features-hub",
  "rank-tracking",
  "serp-history",
  "keyword-research",
  "domain-overview",
  "backlinks",
  "search-console",
  "mcp-server",
  "api",
  "integrations",
  "chrome",
  "home",
  "credits",
  "byok",
  "self-host",
  "pricing",
  "agency",
] as const;

export const MARKETING_CTA_ACTIONS = [
  "signup",
  "signup_form",
  "demo",
  "self_host",
  "docs",
  "calculator",
  "pricing",
  "features",
  "copy_command",
] as const;

export type ProductModule = (typeof PRODUCT_MODULES)[number];
export type NavigationClickSource = "sidebar" | "command_palette" | "getting_started_nav";

/** Read only the allowlisted section; project, market and resource IDs never leave the browser. */
export function productModuleForPath(path: string): ProductModule | null {
  const section = /^\/app\/[^/?#]+\/(?:m\/[^/?#]+\/)?([^/?#]+)(?:[/?#]|$)/.exec(path)?.[1];
  if (section === "providers") return "integrations";
  if (section === "prompt-playground" || section === "model-playground") return "prompt-explorer";
  if (section === "timeline" || section === "annotations") return "annotations";
  return PRODUCT_MODULES.find((module) => module === section) ?? null;
}
