export const INSTANCE_SETTING_DEFAULTS = {
  email_daily_send_cap: 100,
  email_monthly_send_cap: 3_000,
  free_check_review_budget_cents: 500,
  free_first_check_enabled: 0,
  free_first_check_hourly_budget_cents: 100,
  free_first_check_monthly_budget_cents: 4_000,
  free_first_result_enabled: 0,
  free_search_console_live_reads_per_hour: 60,
  free_search_console_max_projects: 3,
  free_search_console_sync_interval_minutes: 720,
  free_start_check_enabled: 0,
  free_start_check_ip_daily_limit: 10,
  free_start_check_max_keywords: 5,
  google_signup_cap: 100,
} as const;

export const PROVIDER_INSTANCE_SLUG_SETTING_KEY = "instance_slug";
export const LEGACY_PROVIDER_INSTANCE_SLUG_SETTING_KEY = "provider_instance_slug";

export type InstanceSettingKey = keyof typeof INSTANCE_SETTING_DEFAULTS;

export const INSTANCE_SETTING_KEYS = Object.keys(INSTANCE_SETTING_DEFAULTS) as InstanceSettingKey[];

const parsers: Record<InstanceSettingKey, (value: string) => number | null> = {
  email_daily_send_cap: positiveInteger,
  email_monthly_send_cap: positiveInteger,
  free_check_review_budget_cents: nonNegativeInteger,
  free_first_check_enabled: binaryFlag,
  free_first_check_hourly_budget_cents: nonNegativeInteger,
  free_first_check_monthly_budget_cents: nonNegativeInteger,
  free_first_result_enabled: binaryFlag,
  free_search_console_live_reads_per_hour: nonNegativeInteger,
  free_search_console_max_projects: nonNegativeInteger,
  free_search_console_sync_interval_minutes: positiveInteger,
  free_start_check_enabled: binaryFlag,
  free_start_check_ip_daily_limit: positiveInteger,
  free_start_check_max_keywords: positiveInteger,
  google_signup_cap: positiveInteger,
};

function binaryFlag(value: string): 0 | 1 | null {
  const normalized = value.trim();
  if (normalized === "0") return 0;
  if (normalized === "1") return 1;
  return null;
}

function positiveInteger(value: string) {
  const normalized = value.trim();
  if (!/^[1-9]\d*$/.test(normalized)) {
    return null;
  }
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function nonNegativeInteger(value: string) {
  const normalized = value.trim();
  if (!/^(?:0|[1-9]\d*)$/.test(normalized)) {
    return null;
  }
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function parseInstanceSettingValue(key: InstanceSettingKey, value: string) {
  return parsers[key](value);
}

export function isInstanceSettingKey(value: string): value is InstanceSettingKey {
  return Object.hasOwn(INSTANCE_SETTING_DEFAULTS, value);
}

export function parseProviderInstanceSlug(value: string) {
  const normalized = value.trim().toLowerCase().replace(/_/g, "-");
  return /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(normalized) ? normalized : null;
}
