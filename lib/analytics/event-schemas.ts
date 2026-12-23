import { activeLocaleValues } from "@/i18n/config";
import {
  ANALYTICS_CONTROL_IDS,
  type AnalyticsControlId,
  type AnalyticsControlModule,
} from "@/lib/analytics/controls";
import {
  acquisitionCampaignSchema,
  acquisitionMediumSchema,
  acquisitionSourceSchema,
  billingPlanCodeSchema,
} from "@/lib/analytics/event-contract-extension";
import {
  FORBIDDEN_PROPERTY_KEYS,
  FREE_CHECK_REFUSAL_REASONS,
  LOGIN_FAILURE_REASONS,
  LOGIN_METHODS,
  MARKETING_CTA_ACTIONS,
  MARKETING_CTA_PAGES,
  PRODUCT_MODULES,
} from "@/lib/analytics/product-interaction-contract";
import { WINDOW_PRESETS } from "@/lib/search-insights/constants";
import { z } from "zod";
import { SEO_COST_VOLUME_BUCKETS } from "./seo-cost-calculator";
import { SEO_TOOL_IDS, SEO_TOOL_LINK_SOURCES, SEO_TOOL_LINK_TARGETS } from "./seo-tools";

const empty = z.object({});
const activeLocale = z.enum(activeLocaleValues);
const provider = z.enum(["dataforseo", "ga4", "gsc", "local-sequence", "plausible", "serpapi"]);
const surface = z.enum(["getting_started", "onboarding", "settings"]);
const freeCheckMode = z.enum(["starter", "verified"]);
const setupStep = z.enum(["add_keywords", "connect_source", "create_project", "first_check"]);
const frequency = z.enum(["custom_cron", "daily", "manual", "monthly", "paused", "weekly"]);
const requestTrigger = z.enum(["manual", "scheduled", "api", "unknown"]);
const channel = z.enum(["organic", "paid"]);
const loginMethod = z.enum(LOGIN_METHODS);
const loginFailureReason = z.enum(LOGIN_FAILURE_REASONS);
const planCode = billingPlanCodeSchema;
const billingInterval = z.enum(["monthly", "annual"]);
const cents = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export { FORBIDDEN_PROPERTY_KEYS, FREE_CHECK_REFUSAL_REASONS };
export type FreeCheckRefusalReason = (typeof FREE_CHECK_REFUSAL_REASONS)[number];

export type UiOptionSelectedProps = {
  control: AnalyticsControlId;
  module: AnalyticsControlModule;
  value: boolean | number | string | string[];
};

const uiOptionSelectedSchema: z.ZodType<UiOptionSelectedProps> = z
  .object({
    control: z.enum(ANALYTICS_CONTROL_IDS),
    module: z.enum(["getting_started", "onboarding"]),
    value: z.union([
      z.boolean(),
      z.number().finite(),
      z.string().max(120),
      z.array(z.string().max(120)).max(20),
    ]),
  })
  .superRefine(({ control, module }, ctx) => {
    if (control.startsWith(`${module}.`)) return;
    ctx.addIssue({ code: "custom", message: "Analytics control and module must match." });
  });

export const analyticsEventSchemas = {
  seo_challenge_joined: z.strictObject({}),
  seo_challenge_card_ready: z.strictObject({ elapsed_ms: z.number().int().min(0).max(86_400_000) }),
  seo_challenge_card_download_clicked: z.strictObject({}),
  seo_cost_calculator_changed: z.strictObject({
    surface: z.enum(["home", "pricing"]),
    selection: z.enum(["light", "steady", "busy", "custom"]),
    frequency: z.enum(["weekly", "daily"]),
    funding_mode: z.enum(["credits", "byok"]),
    rank_volume: z.enum(SEO_COST_VOLUME_BUCKETS),
    research_volume: z.enum(SEO_COST_VOLUME_BUCKETS),
    domain_volume: z.enum(SEO_COST_VOLUME_BUCKETS),
    backlink_volume: z.enum(SEO_COST_VOLUME_BUCKETS),
  }),
  seo_tool_opened: z.strictObject({
    tool: z.enum(SEO_TOOL_LINK_TARGETS),
    source: z.enum(SEO_TOOL_LINK_SOURCES),
  }),
  seo_tool_used: z.strictObject({ tool: z.enum(SEO_TOOL_IDS) }),
  analytics_data_synced: z.object({
    provider: z.enum(["gsc", "ga4", "plausible"]),
    trigger: requestTrigger,
  }),
  module_navigation_clicked: z.object({
    module: z.enum(PRODUCT_MODULES),
    source: z.enum(["sidebar", "command_palette", "getting_started_nav"]),
  }),
  product_action_clicked: z.object({
    module: z.literal("rank-tracker"),
    action: z.enum(["add", "import", "export"]),
    source: z.enum(["command_palette", "rank_tracker_toolbar"]),
  }),
  affiliate_waitlist_joined: z.object({ locale: activeLocale }),
  ios_beta_joined: z.object({ locale: activeLocale }),
  newsletter_joined: z.object({ locale: activeLocale, placement: z.literal("home") }),
  $pageview: z.object({ $current_url: z.string().url() }),
  consent_updated: z.object({
    analytics: z.boolean(),
    replay: z.boolean(),
    version: z.number().int().positive(),
    prompt_variant: z.enum(["immediate", "delayed_5s", "replay_update"]).optional(),
    decision_source: z.enum(["banner", "banner_settings"]).optional(),
    decision_ms: z.number().int().min(0).max(86_400_000).optional(),
  }),
  getting_started_cta_clicked: z.object({
    card: z.enum(["ai", "github", "team"]).optional(),
    cta: z.enum(["accelerate", "go_further", "primary"]),
    step: setupStep,
  }),
  free_check_offered: z.object({}).strict(),
  free_check_granted: z.strictObject({
    keyword_count: z.number().int().min(1).max(25),
    mode: freeCheckMode.optional(),
  }),
  free_check_refused: z.strictObject({
    mode: freeCheckMode.optional(),
    reason: z.enum(FREE_CHECK_REFUSAL_REASONS),
  }),
  free_request_used: z.object({
    provider: z.literal("ahrefs"),
    feature: z.literal("domain_rating"),
    trigger: requestTrigger,
  }),
  keywords_added: z.object({
    keyword_count: z.number().int().nonnegative(),
    market_count: z.number().int().nonnegative(),
    source: z.enum(["manual", "search_console"]),
    surface,
  }),
  landing_cost_estimate_opened: empty,
  landing_cta_submitted: z.object({ has_website: z.boolean() }),
  language_switched: z.object({
    from: activeLocale,
    surface: z.enum(["marketing_header", "marketing_mobile_menu"]),
    to: activeLocale,
  }),
  marketing_cta_clicked: z.object({
    page: z.enum(MARKETING_CTA_PAGES),
    cta: z.enum(MARKETING_CTA_ACTIONS),
    slot: z.enum(["hero", "inline", "strip", "closing", "sticky", "menu_featured", "nav"]),
    page_version: z.enum(["legacy", "outcomes_v2"]).optional(),
    tool: z.enum(SEO_TOOL_IDS).optional(),
  }),
  onboarding_entered: empty,
  onboarding_quiz_answered: z.object({
    answerIds: z.array(z.string().max(120)).max(20),
    questionId: z.string().max(120),
    quizVersion: z.number().int().positive(),
  }),
  onboarding_quiz_completed: z.object({ quizVersion: z.number().int().positive() }),
  onboarding_quiz_skipped: z.object({ quizVersion: z.number().int().positive() }),
  onboarding_completed: z.object({
    first_check_ran: z.boolean(),
    has_provider: z.boolean(),
    keyword_count: z.number().int().nonnegative(),
  }),
  onboarding_project_created: z.object({ frequency }),
  project_created: z.strictObject({ has_domain: z.boolean() }),
  paid_request_used: z.object({
    provider: z.enum(["dataforseo", "serpapi"]),
    feature: z.enum([
      "ai_visibility",
      "ai_tracking",
      "prompt_explorer",
      "prompt_research",
      "backlinks",
      "domain_overview",
      "keyword_metrics",
      "keyword_research",
      "local_scan",
      "rank_check",
      "ranked_keywords",
    ]),
    trigger: requestTrigger,
    payment: z.enum(["byok", "credits"]),
  }),
  onboarding_step_skipped: z.object({
    reason: z
      .enum(["cost_unclear", "just_exploring", "later", "no_provider_account"])
      .nullable()
      .optional(),
    step: setupStep,
  }),
  provider_connected: z.object({ provider, surface }),
  provider_connection_tested: z.object({
    error_category: z
      .enum(["authentication", "configuration", "network", "quota", "rate_limit", "unknown"])
      .nullable(),
    ok: z.boolean(),
    provider,
  }),
  login_failed: z.strictObject({ method: loginMethod, reason: loginFailureReason }),
  login_started: z.strictObject({ method: loginMethod }),
  login_succeeded: z.strictObject({ method: loginMethod }),
  rank_check_preview_completed: z.object({
    duration_ms: z.number().int().nonnegative(),
    free_check_mode: freeCheckMode.optional(),
    provider,
    status: z.enum(["completed", "failed", "queued"]),
    surface: z.enum(["dashboard", "getting_started", "onboarding", "rank_tracker"]),
  }),
  search_insights_chip_opened: z.object({ which: z.enum(["band", "overlap"]) }),
  search_insights_comparison_changed: z.object({ comparison: z.string().max(80) }),
  search_insights_csv_exported: z.object({ rows: z.number().int().nonnegative() }),
  search_insights_drawer_pivot: z.object({
    from: z.string().max(80),
    to: z.string().max(80),
  }),
  search_insights_module_viewed: empty,
  search_insights_period_changed: z.object({
    window: z.enum(WINDOW_PRESETS.map(({ id }) => id)),
  }),
  search_insights_track_clicked: z.object({ source: z.enum(["drawer", "row"]) }),
  setup_video_opened: z.object({ step: setupStep }),
  ui_option_selected: uiOptionSelectedSchema,
  account_offer_viewed: z.strictObject({ channel, interval: billingInterval.optional() }),
  account_offer_checkout_started: z.strictObject({ channel, interval: billingInterval }),
  app_store_purchase_confirmed: z.strictObject({
    environment: z.enum(["production", "sandbox"]),
    kind: z.enum(["credits", "subscription"]),
    pack_principal_cents: cents.optional(),
    plan_code: planCode.optional(),
  }),
  billing_checkout_started: z.strictObject({
    kind: z.enum(["topup", "subscription", "trial_card"]),
    plan_code: planCode.optional(),
    interval: billingInterval.optional(),
    currency: z.literal("usd"),
    amount_cents: cents.optional(),
    principal_cents: cents.optional(),
  }),
  billing_trial_started: z.strictObject({
    kind: z.literal("subscription"),
    plan_code: planCode.optional(),
    interval: billingInterval.optional(),
    currency: z.literal("usd"),
  }),
  domain_verified: z.strictObject({ method: z.enum(["dns_txt", "search_console"]) }),
  first_result_received: z.strictObject({
    surface: z.enum(["app", "api", "mcp", "email", "alert"]),
  }),
  assistant_first_question: z.strictObject({ funding: z.enum(["byok", "credits", "free"]) }),
  mcp_connected: z.strictObject({}),
  setup_claim_completed: z.strictObject({ channel }),
  user_signed_up: z.strictObject({
    method: z.enum(["apple", "github", "google", "otp"]),
    channel: channel.optional(),
    source: acquisitionSourceSchema.optional(),
    medium: acquisitionMediumSchema.optional(),
    campaign: acquisitionCampaignSchema.optional(),
  }),
} as const;

export type AnalyticsSchemaEvent = keyof typeof analyticsEventSchemas;

function containsForbiddenKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsForbiddenKey);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(
    ([key, nested]) =>
      (FORBIDDEN_PROPERTY_KEYS as readonly string[]).includes(key.toLowerCase()) ||
      containsForbiddenKey(nested),
  );
}

function pruneForbiddenKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(pruneForbiddenKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key]) => !(FORBIDDEN_PROPERTY_KEYS as readonly string[]).includes(key.toLowerCase()),
      )
      .map(([key, nested]) => [key, pruneForbiddenKeys(nested)]),
  );
}

export function validateEventProps(event: string, props: unknown): Record<string, unknown> {
  const schema = analyticsEventSchemas[event as AnalyticsSchemaEvent];
  const strict = process.env.NODE_ENV !== "production";
  if (containsForbiddenKey(props) && strict) {
    throw new Error(`Invalid analytics properties for ${event}.`);
  }
  const pruned = pruneForbiddenKeys(props ?? {}) as Record<string, unknown>;
  if (!schema) return pruned;
  const result = schema.safeParse(pruned);
  if (!result.success) {
    if (strict) throw new Error(`Invalid analytics properties for ${event}.`);
    return {};
  }
  if (strict && Object.keys(result.data).length !== Object.keys(pruned).length) {
    throw new Error(`Unknown analytics properties for ${event}.`);
  }
  return result.data;
}
