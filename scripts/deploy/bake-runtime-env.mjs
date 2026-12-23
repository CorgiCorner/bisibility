#!/usr/bin/env node
// Some managed runtimes expose env only at build time; bake missing values into a
// gitignored server-only module so secrets cannot enter the client bundle.
import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

export const bakedRuntimeEnvKeys = [
  "ACHIEVEMENTS_ENABLED",
  "ACHIEVEMENTS_EMAIL_ENABLED",
  "APP_REVISION",
  "APP_VERSION",
  "METERING_NAMESPACE",
  "MODEL_PLAYGROUND_WORKER_ENABLED",
  "ASSISTANT_ENABLED",
  "ASSISTANT_MODELS_JSON",
  "PROVIDER_RECOVERY",
  "PROVIDER_RECOVERY_DIGEST",
  "LOCAL_MONITOR_RECURRING_ENABLED",
  "AUDIT_IP_HMAC_SECRET",
  "AUDIT_RETENTION_DAYS",
  "DATABASE_URL",
  "DATABASE_POOL_MAX",
  "DATABASE_CONNECT_TIMEOUT_MS",
  "DATABASE_IDLE_TIMEOUT_MS",
  "DATABASE_APPLICATION_NAME",
  "ANALYTICS_READ_TIMEOUT_MS",
  "REDIS_URL",
  "REDIS_TLS_CA_B64",
  "REDIS_CONNECT_MAX_RETRIES",
  "REDIS_CONNECT_TIMEOUT_MS",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_SECRETS",
  "BETTER_AUTH_URL",
  "SITE_URL",
  "NEXT_PUBLIC_SENTRY_DSN",
  "NEXT_PUBLIC_LOGODEV_TOKEN",
  "NEXT_PUBLIC_DOMAIN_ICONS",
  "NEXT_PUBLIC_PLAUSIBLE_DOMAIN",
  "NEXT_PUBLIC_PLAUSIBLE_URL",
  "NEXT_PUBLIC_SENTRY_ENVIRONMENT",
  "NEXT_PUBLIC_SENTRY_RELEASE",
  "NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE",
  "NOTIFICATION_TRANSPORT",
  "DEPLOYMENT_ENV",
  "DEPLOYMENT_MODE",
  "ADMIN_REQUIRE_TWO_FACTOR",
  "BISIBILITY_SECRETS_KEY",
  "BISIBILITY_SECRETS_KEYS_RETIRED",
  "BISIBILITY_API_ANON_RATE_LIMIT_PER_MINUTE",
  "BISIBILITY_API_KEY_RATE_LIMIT_PER_MINUTE",
  "BISIBILITY_CLIENT_IP_HEADER",
  "BISIBILITY_CLIENT_IP_XFF_DEPTH",
  "BISIBILITY_MIGRATION_HOLD_TTL_HOURS",
  "BISIBILITY_MAX_KEYWORDS_PER_PROJECT",
  "BISIBILITY_MAX_PROJECTS_PER_USER",
  "BISIBILITY_PROVIDER_RATE_LIMIT_DATAFORSEO_PER_MINUTE",
  "BISIBILITY_PROVIDER_RATE_LIMIT_DATAFORSEO_WINDOW_SECONDS",
  "BISIBILITY_PROVIDER_RATE_LIMIT_DISABLED",
  "BISIBILITY_PROVIDER_RATE_LIMIT_GA4_PER_MINUTE",
  "BISIBILITY_PROVIDER_RATE_LIMIT_GA4_WINDOW_SECONDS",
  "BISIBILITY_PROVIDER_RATE_LIMIT_GSC_PER_MINUTE",
  "BISIBILITY_PROVIDER_RATE_LIMIT_GSC_WINDOW_SECONDS",
  "BISIBILITY_PROVIDER_RATE_LIMIT_SERPAPI_PER_MINUTE",
  "BISIBILITY_PROVIDER_RATE_LIMIT_SERPAPI_WINDOW_SECONDS",
  "AI_SEARCH_ALERT_RULES_ENABLED",
  "DATAFORSEO_LOGIN",
  "DATAFORSEO_PASSWORD",
  "DATA_REGION",
  "DEMO_FIXED_OTP",
  "READ_ONLY_DEMO",
  "DEMO_MODE",
  "DEMO_OWNER_ID",
  "DEMO_USER_ID",
  "DEMO_PROJECT_ID",
  "DEMO_INSTANCE_INSECURE_AUTH_ACK",
  "EMAIL_ALERTS_FROM",
  "EMAIL_DAILY_BUDGET_BULK",
  "EMAIL_DAILY_BUDGET_TRANSACTIONAL",
  "EMAIL_FOUNDER_FROM",
  "EMAIL_FOUNDER_NAME",
  "EMAIL_FROM",
  "EMAIL_PROVIDER",
  "EMAIL_NOTIFICATIONS_DISABLED",
  "GITHUB_API_TOKEN",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "INDEXNOW_KEY",
  "INTERNAL_PROBE_TOKEN",
  "OPS_EVENTS_ENABLED",
  "OPS_HEARTBEAT_CRON",
  "OPS_HEARTBEAT_TZ",
  "OPS_NOTIFY_MODE",
  "OPS_SLACK_INCLUDE_NAMES",
  "OPS_SLACK_WEBHOOK_URL",
  "OPS_THROTTLE_MINUTES",
  "RANK_CHECK_SCHEDULER_MODE",
  "RANK_CHECK_RECONCILER_ENABLED",
  "RAILWAY_TEMPLATE_URL",
  "RESEND_API_KEY",
  "SES_CONFIGURATION_SET",
  "SES_REGION",
  "SERPAPI_API_KEY",
  "SENTRY_DSN",
  "SENTRY_ENVIRONMENT",
  "SENTRY_RELEASE",
  "SENTRY_TRACES_SAMPLE_RATE",
  "SCHEDULER_DRIVER",
  "SCHEDULER_MODE",
  "SEARCH_INSIGHTS_OVERLAP_WORK_MEM_MB",
  "SEARCH_INSIGHTS_TIMING_RECORD_RATE",
  "SEARCH_SYNC_IMPORT_MONTHS",
  "SEARCH_SYNC_PACE",
  "SLACK_CLIENT_ID",
  "SLACK_CLIENT_SECRET",
  "SMTP_URL",
  "STALE_CHECKS_INTERVAL",
  "TEMPORAL_ADDRESS",
  "TEMPORAL_API_KEY",
  "TEMPORAL_CONNECT_FAILURE_COOLDOWN_MS",
  "TEMPORAL_CONNECT_TIMEOUT_MS",
  "TEMPORAL_NAMESPACE",
  "TEMPORAL_ALERT_DELIVERY_TASK_QUEUE",
  "TEMPORAL_TASK_QUEUE",
  "TEMPORAL_MAX_CONCURRENT_ACTIVITIES",
  "TEMPORAL_TLS",
  "TEMPORAL_UI_URL",
  "TRAFFIC_SNAPSHOT_RETENTION_DAYS",
  "TRAFFIC_SYNC_CRON",
  "TRAFFIC_SYNC_ENABLED",
  "WEBHOOK_ALLOW_PRIVATE_NETWORK",
  "WORKER_LIVENESS_TIMEOUT_MS",
  "WORKER_INTENT_POLL_INTERVAL_MS",
];

const OUT = "lib/deployment/runtime-env.generated.ts";

function formatBakedEnv(values) {
  const entries = Object.entries(values);
  if (entries.length === 0) {
    return "{}";
  }

  const lines = entries.map(([key, value]) => {
    const encoded = JSON.stringify(value);
    const inline = `  ${key}: ${encoded},`;
    return inline.length <= 100 ? inline : `  ${key}:\n    ${encoded},`;
  });
  return `{\n${lines.join("\n")}\n}`;
}

export function collectBakedEnvironment(env = process.env) {
  const baked = {};
  const editableDemo = env.DEMO_MODE === "editable" && env.DEPLOYMENT_MODE !== "cloud";
  for (const key of bakedRuntimeEnvKeys) {
    if (key === "EMAIL_NOTIFICATIONS_DISABLED" && !editableDemo) continue;
    const value = env[key];
    if (value != null && value !== "") {
      baked[key] = value;
    }
  }
  return baked;
}

export function renderBakedRuntimeEnvironment(env = process.env) {
  const baked = collectBakedEnvironment(env);
  const revision = /^[0-9a-f]{40}$/.test(baked.APP_REVISION ?? "")
    ? baked.APP_REVISION
    : "unknown";
  return `// AUTO-GENERATED by scripts/deploy/bake-runtime-env.mjs at build time. Do not edit or commit.
import "server-only";

const BAKED: Record<string, string> = ${formatBakedEnv(baked)};

// Read identity from the generated module, never from mutable runtime env.
export const getBakedAppRevision = () => ${JSON.stringify(revision)};

// Fill only keys the runtime did not already provide, so platforms that DO
// inject env at request time take precedence over the build-time snapshot.
for (const [key, value] of Object.entries(BAKED)) {
  if (process.env[key] === undefined) {
    process.env[key] = value;
  }
}
`;
}

export function writeBakedRuntimeEnvironment({
  env = process.env,
  outputPath = OUT,
} = {}) {
  const baked = collectBakedEnvironment(env);
  const file = renderBakedRuntimeEnvironment(env);
  // Generated secrets must be owner-only; chmod explicitly because write mode applies only on create.
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, file, { mode: 0o600 });
  chmodSync(outputPath, 0o600);
  console.log(
    `[bake-runtime-env] wrote ${outputPath} with ${Object.keys(baked).length} key(s): ${Object.keys(baked).join(", ") || "(none)"}`,
  );
}

export function checkBakedRuntimeEnvironment({
  env = process.env,
  outputPath = OUT,
} = {}) {
  let actual;
  let mode;
  try {
    actual = readFileSync(outputPath, "utf8");
    mode = statSync(outputPath).mode & 0o777;
  } catch {
    throw new Error(`[bake-runtime-env] ${outputPath} is missing or unreadable`);
  }
  if (actual !== renderBakedRuntimeEnvironment(env) || mode !== 0o600) {
    throw new Error(`[bake-runtime-env] ${outputPath} does not match the current environment`);
  }
  console.log(`[bake-runtime-env] verified ${outputPath}`);
}

export function main(args = process.argv.slice(2)) {
  if (args.length === 0) {
    writeBakedRuntimeEnvironment();
    return;
  }
  if (args.length === 1 && args[0] === "--check") {
    checkBakedRuntimeEnvironment();
    return;
  }
  throw new Error("Usage: bake-runtime-env.mjs [--check]");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
