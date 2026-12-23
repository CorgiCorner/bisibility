import type * as Sentry from "@sentry/nextjs";

// Loading the reporting SDK costs real compile and startup time, so a deployment without a
// DSN never pulls it into the server or edge runtime. The value is read per call rather
// than at module scope, because on the Node runtime the deployment environment can arrive
// through the baked env module, which is imported below and only fills the keys the
// platform did not already provide.
async function resolveErrorSinkDsn() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./lib/deployment/runtime-env.generated");
  }

  return process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
}

export async function register() {
  const errorSinkDsn = await resolveErrorSinkDsn();
  const { registerRequestDiagnosticSink } = await import("./lib/observability/request-diagnostics");
  registerRequestDiagnosticSink(undefined);

  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./lib/model-playground/runtime-registration");
    const { startModelPlaygroundRecoverySweep } = await import(
      "./lib/model-playground/recovery-schedule"
    );
    startModelPlaygroundRecoverySweep();
    const { warnDeprecatedInspectionDailyBudget } = await import(
      "./lib/deployment/deprecated-inspection-budget"
    );
    const { rankCheckSchedulerMode, warnRetiredRankSchedulerConfiguration } = await import(
      "./lib/rank-check/scheduler-mode"
    );
    rankCheckSchedulerMode();
    warnRetiredRankSchedulerConfiguration();
    warnDeprecatedInspectionDailyBudget();
    if (errorSinkDsn) {
      await import("./sentry.server.config");
    }
    // Migrations and public origins are deliberately not checked here. Next caches a rejected
    // register(), so one pending migration, one database blip or one wrong URL would turn every
    // route, liveness included, into a 500. /api/v1/readiness reports pending migrations; the
    // worker checks them before it starts.
  }

  if (process.env.NEXT_RUNTIME === "edge" && errorSinkDsn) {
    await import("./sentry.edge.config");
  }

  if (errorSinkDsn && ["nodejs", "edge"].includes(process.env.NEXT_RUNTIME ?? "")) {
    const sdk = await import("@sentry/nextjs");
    registerRequestDiagnosticSink((name, value) => sdk.getActiveSpan()?.setAttribute(name, value));
  }
}

export const onRequestError: typeof Sentry.captureRequestError = async (...args) => {
  if (!(await resolveErrorSinkDsn())) {
    return;
  }

  const sentry = await import("@sentry/nextjs");
  await sentry.captureRequestError(...args);
};
