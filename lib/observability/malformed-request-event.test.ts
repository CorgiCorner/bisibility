import type { ErrorEvent } from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMalformedRequestEvent } from "./malformed-request-event";

const sdk = vi.hoisted(() => ({ init: vi.fn(), nativeNodeFetchIntegration: vi.fn() }));
vi.mock("@sentry/nextjs", () => sdk);
vi.mock("../deployment/runtime-env.generated", () => ({}));

const ROUTER_STATE = "The router state header was sent but could not be parsed.";
const FORM_DATA = "Failed to parse body as FormData.";

function event(type: string, value: string, url?: string): ErrorEvent {
  return {
    type: undefined,
    exception: { values: [{ type, value }] },
    ...(url ? { request: { method: "POST", url } } : {}),
  };
}

describe("malformed request events", () => {
  it.each([
    ["a forged router state header", event("Error", ROUTER_STATE, "https://example.com/")],
    ["a forged router state header without a request", event("Error", ROUTER_STATE)],
    ["a broken multipart body on a page", event("TypeError", FORM_DATA, "https://example.com/")],
    ["a broken multipart body on a nested page", event("TypeError", FORM_DATA, "/pricing")],
    ["a page that only starts like the API", event("TypeError", FORM_DATA, "/apiary")],
  ])("drops %s", (_name, malformed) => {
    expect(isMalformedRequestEvent(malformed)).toBe(true);
  });

  it.each([
    ["an event without an exception", { type: undefined } as ErrorEvent],
    ["another error", event("Error", "Unrelated failure", "https://example.com/")],
    ["the same text under another error type", event("TypeError", ROUTER_STATE)],
    ["a multipart failure in an API handler", event("TypeError", FORM_DATA, "/api/v1/import")],
    [
      "a multipart failure at the API root",
      event("TypeError", FORM_DATA, "https://example.com/api"),
    ],
    ["a multipart failure with no request", event("TypeError", FORM_DATA)],
    ["a multipart failure with an unparsable URL", event("TypeError", FORM_DATA, "https://")],
    [
      "a failure that application code wrapped",
      {
        type: undefined,
        exception: {
          values: [
            { type: "Error", value: ROUTER_STATE },
            { type: "Error", value: "Render failed" },
          ],
        },
      } as ErrorEvent,
    ],
  ])("keeps %s", (_name, kept) => {
    expect(isMalformedRequestEvent(kept)).toBe(false);
  });
});

describe("server error filtering", () => {
  beforeEach(() => {
    vi.resetModules();
    sdk.init.mockClear();
    vi.stubEnv("SENTRY_DSN", "https://telemetry.example.com/1");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("drops malformed requests in beforeSend and still redacts what it keeps", async () => {
    await import("../../sentry.server.config");
    const beforeSend = sdk.init.mock.calls[0][0].beforeSend as (
      event: ErrorEvent,
    ) => ErrorEvent | null;

    expect(beforeSend(event("Error", ROUTER_STATE, "https://example.com/"))).toBeNull();
    expect(
      beforeSend(event("Error", "Unrelated failure", "https://example.com/?token=fixture")),
    ).toMatchObject({ request: { url: "https://example.com/?token=[redacted]" } });
  });
});
