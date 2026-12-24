import type { NodeOptions } from "@sentry/nextjs";

// Header, query and cookie names that identify a person or their network, on top of the
// credential names the SDK always filters.
const PERSONAL_KEY_PARTS = ["forwarded", "proxied", "-ip", "remote-", "via", "-user"];

/**
 * What every Sentry client may collect. An unset category means "collect" to the SDK, so each one
 * that can carry personal data or customer content is listed, including the ones we do not use.
 */
const dataCollection: NodeOptions["dataCollection"] = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { deny: PERSONAL_KEY_PARTS },
    response: { deny: PERSONAL_KEY_PARTS },
  },
  httpBodies: [],
  urlQueryParams: { deny: PERSONAL_KEY_PARTS },
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  frameContextLines: 7,
};

/** Shared by the browser, server, edge and worker clients. Spread it into every `Sentry.init`. */
export const sentryPrivacyOptions = {
  dataCollection,
  // Traces are sent as whole transactions, because `beforeSendTransaction` and the static
  // `beforeSendSpan` scrub them. In the default "stream" mode the SDK silently skips both hooks.
  traceLifecycle: "static",
  // Fixed-text messages keep grouping by their text instead of by the call site.
  attachStacktrace: false,
} as const satisfies Partial<NodeOptions>;
