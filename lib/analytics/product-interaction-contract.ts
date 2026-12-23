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
  "demo",
  "tools",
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

/** Property names no analytics event may carry, at any depth. */
export const FORBIDDEN_PROPERTY_KEYS = [
  "api_key",
  "credentials",
  "domain",
  "email",
  "fbclid",
  "gbraid",
  "gclid",
  "hostname",
  "keyword",
  "keywords",
  "li_fat_id",
  "login",
  "msclkid",
  "password",
  "ttclid",
  "wbraid",
  "website",
] as const;

export const FREE_CHECK_REFUSAL_REASONS = [
  "account_already_used",
  "apple_sign_in_required",
  "attestation_failed",
  "budget_exhausted",
  "device_already_used",
  "device_check_unavailable",
  "disabled",
  "disposable_email_domain",
  "domain_already_used",
  "domain_not_verified",
  "email_not_verified",
  "hourly_budget_exhausted",
  "human_verification_failed",
  "identity_already_used",
  "ip_rate_limited",
  "no_keywords",
  "not_free_plan",
  "not_project_owner",
  "paid_coverage_history",
  "provider_unavailable",
  "untrusted_ip",
  "user_inactive",
] as const;

export const LOGIN_METHODS = ["apple_native", "github", "google", "otp"] as const;

export const LOGIN_FAILURE_REASONS = [
  "blocked",
  "email_capacity",
  "email_not_configured",
  "delivery_failed",
  "invalid_code",
  "oauth_error",
  "rate_limited",
  "unknown",
  "verification_failed",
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
