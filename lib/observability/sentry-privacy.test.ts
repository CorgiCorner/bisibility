import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

// The installed SDK runs here, not a mock: an SDK release can rename an option or stop calling a
// hook without a type error, and only the envelope shows what would leave the server.
const envelopes = vi.hoisted((): unknown[] => []);
vi.mock("@sentry/nextjs", async (importOriginal) => {
  const sdk = await importOriginal<typeof import("@sentry/nextjs")>();
  const init: typeof sdk.init = (options) =>
    sdk.init({
      ...options,
      transport: () => ({
        send: async (envelope: unknown) => {
          envelopes.push(envelope);
          return {};
        },
        flush: async () => true,
      }),
    });
  return { ...sdk, init };
});
vi.mock("../deployment/runtime-env.generated", () => ({}));

const secret = "fixture-private-value";
const address = "203.0.113.7";

beforeAll(async () => {
  vi.stubEnv("SENTRY_DSN", "https://public@telemetry.example.com/1");
  vi.stubEnv("SENTRY_TRACES_SAMPLE_RATE", "1");
  await import("../../sentry.server.config");
});
beforeEach(() => {
  envelopes.length = 0;
});
afterAll(async () => {
  const sdk = await import("@sentry/nextjs");
  await sdk.close(1000);
  vi.unstubAllEnvs();
});

/** Runs `report` inside a request that carries credentials and returns what was sent. */
async function sentDuringRequest(report: (sdk: typeof import("@sentry/nextjs")) => void) {
  const sdk = await import("@sentry/nextjs");
  sdk.withIsolationScope((scope) => {
    scope.setSDKProcessingMetadata({
      ipAddress: address,
      normalizedRequest: {
        method: "POST",
        url: `https://app.example.com/reset?token=${secret}`,
        query_string: `token=${secret}`,
        headers: {
          accept: "text/html",
          authorization: `Bearer ${secret}`,
          cookie: `better-auth.session_token=${secret}; plain=${secret}`,
          "x-forwarded-for": address,
          "x-vercel-proxied-for": address,
        },
      },
    });
    report(sdk);
  });
  await sdk.flush(1000);
  return JSON.stringify(envelopes);
}

it("sends an error without cookies, credentials or the visitor address", async () => {
  const sent = await sentDuringRequest((sdk) => sdk.captureException(new Error("route failed")));

  expect(sent).toContain("route failed");
  expect(sent).toContain("https://app.example.com/reset");
  expect(sent).toContain("text/html");
  expect(sent).not.toContain(secret);
  expect(sent).not.toContain(address);
});

it("sends a trace as one transaction that went through the redaction hook", async () => {
  const sent = await sentDuringRequest((sdk) =>
    sdk.startSpan({ name: "route", op: "http.server" }, () =>
      sdk.startSpan(
        {
          name: `GET https://provider.example.com/?api_key=${secret}`,
          attributes: { "url.query": `api_key=${secret}` },
        },
        () => undefined,
      ),
    ),
  );

  expect(sent).toContain('"type":"transaction"');
  expect(sent).toContain("https://provider.example.com/");
  expect(sent).not.toContain(secret);
  expect(sent).not.toContain(address);
});

it("sends only the command name of a Redis span, because a key can hold an address", async () => {
  const command = `EVAL \nlocal key = KEYS[1] 1 ratelimit:anonymous:ip:${address} 60`;
  const sent = await sentDuringRequest((sdk) =>
    sdk.startSpan({ name: "route", op: "http.server" }, () => {
      for (const system of ["db.system.name", "db.system"])
        sdk.startSpan(
          {
            name: command,
            op: "db.redis",
            attributes: { [system]: "redis", "db.query.text": command, "db.statement": command },
          },
          () => undefined,
        );
    }),
  );

  expect(sent).toContain('"db.query.text":"EVAL"');
  expect(sent).toContain('"db.statement":"EVAL"');
  expect(sent).toContain('"description":"EVAL"');
  expect(sent).not.toContain("anonymous");
  expect(sent).not.toContain(address);
});

it("collects no request or response bodies, users, queries or model content", async () => {
  const sdk = await import("@sentry/nextjs");

  expect(sdk.getClient()?.getDataCollectionOptions()).toMatchObject({
    userInfo: false,
    cookies: false,
    httpBodies: [],
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
  });
});

it("adds no stack trace to a fixed-text message, so its issue keeps its grouping", async () => {
  const sent = await sentDuringRequest((sdk) => sdk.captureMessage("fixed text"));

  expect(sent).toContain("fixed text");
  expect(sent).not.toContain("stacktrace");
});
