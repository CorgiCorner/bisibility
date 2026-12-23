import { readFileSync } from "node:fs";
import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FILTERED_URL_VALUE,
  MAX_SCRUB_DEPTH,
  MAX_SCRUB_TEXT_LENGTH,
  MAX_SCRUB_VALUES,
  scrubBreadcrumb,
  scrubErrorEvent,
  scrubSpan,
  scrubTelemetryText,
  scrubTelemetryUrl,
  scrubTelemetryValue,
  scrubTransactionEvent,
  TRUNCATED_TEXT_MARKER,
} from "./telemetry-url-scrub";

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
  withStaticSpan: vi.fn((hook: unknown) => hook),
}));
vi.mock("@sentry/nextjs", () => sdk);

// 43 base64url characters, the shape of a link secret carried in a fragment.
const secret = "Zq3m_P8vY2kLx-9sWt4bNc7RhJd1Fg5AeUo0iKyTpXw";
const page = `https://app.example.com/claim/setup#${secret}`;

afterEach(() => vi.unstubAllEnvs());

describe("scrubTelemetryUrl", () => {
  it.each([
    [page, "https://app.example.com/claim/setup"],
    [`/claim/setup#${secret}`, "/claim/setup"],
    [`/claim#section`, "/claim"],
    [`/a?next=%2Fb&token=${secret}#${secret}`, `/a?next=%2Fb&token=${FILTERED_URL_VALUE}`],
    [`/a?code=${"a1b2c3d4".repeat(5)}`, `/a?code=${FILTERED_URL_VALUE}`],
  ])("removes the secret from %s", (input, expected) => {
    expect(scrubTelemetryUrl(input)).toBe(expected);
    expect(scrubTelemetryUrl(input)).not.toContain(secret);
  });

  it("keeps ordinary query values", () => {
    const url =
      "/keywords?page=2&sort=position&q=rank%20tracker&slug=a-very-long-but-plain-article-slug";
    expect(scrubTelemetryUrl(url)).toBe(url);
  });
});

describe("Sentry payload scrubbing", () => {
  it("scrubs navigation, history and request breadcrumbs", () => {
    const crumbs: Breadcrumb[] = [
      { category: "navigation", data: { from: `/claim/setup#${secret}`, to: "/claim/setup" } },
      { category: "navigation", data: { from: page, to: `/app#${secret}` } },
      { category: "fetch", data: { url: `https://api.example.com/x?t=${secret}`, method: "GET" } },
      { category: "ui.click", message: `link ${page}` },
    ];
    const scrubbed = crumbs.map(scrubBreadcrumb);
    expect(JSON.stringify(scrubbed)).not.toContain(secret);
    expect(scrubbed[0].data).toEqual({ from: "/claim/setup", to: "/claim/setup" });
    expect(scrubbed[2].data).toEqual({
      url: `https://api.example.com/x?t=${FILTERED_URL_VALUE}`,
      method: "GET",
    });
    expect(scrubbed[3].message).toBe("link https://app.example.com/claim/setup");
  });

  it("scrubs the error event request, headers, tags and attached breadcrumbs", () => {
    const event: ErrorEvent = {
      type: undefined,
      request: { url: page, headers: { Referer: page, "User-Agent": "test" } },
      tags: { url: page },
      breadcrumbs: [{ category: "navigation", data: { from: page } }],
    };
    const scrubbed = scrubErrorEvent(event);
    expect(JSON.stringify(scrubbed)).not.toContain(secret);
    expect(scrubbed.request?.url).toBe("https://app.example.com/claim/setup");
    expect(scrubbed.request?.headers?.["User-Agent"]).toBe("test");
  });

  it("scrubs the pageload span url, span data and span descriptions", () => {
    const event = {
      type: "transaction" as const,
      transaction: "/claim/setup",
      request: { url: page },
      contexts: { trace: { trace_id: "t", span_id: "s", data: { "url.full": page } } },
      spans: [
        {
          span_id: "a",
          trace_id: "t",
          start_timestamp: 0,
          description: `GET ${page}`,
          data: { "http.url": page, "url.full": page },
        },
      ],
    };
    const scrubbed = scrubTransactionEvent(event);
    expect(JSON.stringify(scrubbed)).not.toContain(secret);
    expect(scrubbed.contexts?.trace?.data?.["url.full"]).toBe(
      "https://app.example.com/claim/setup",
    );
    expect(scrubbed.spans?.[0].description).toBe("GET https://app.example.com/claim/setup");
    const span = {
      span_id: "b",
      trace_id: "t",
      start_timestamp: 0,
      data: { "url.full": page },
    };
    expect(JSON.stringify(scrubSpan(span))).not.toContain(secret);
  });

  it("wires every browser hook so no report carries a fragment", async () => {
    vi.resetModules();
    sdk.init.mockClear();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://example.com/1");
    const { errorReportingReady } = await import("@/instrumentation-client");
    await errorReportingReady;
    const options = sdk.init.mock.calls[0][0];
    // The SDK calls the transaction and span hooks only in this mode, and only a wrapped span hook.
    expect(options.traceLifecycle).toBe("static");
    expect(sdk.withStaticSpan).toHaveBeenCalledWith(options.beforeSendSpan);
    const crumb = options.beforeBreadcrumb({ category: "navigation", data: { from: page } });
    const error = options.beforeSend({ type: undefined, request: { url: page } });
    const transaction = options.beforeSendTransaction({
      type: "transaction",
      contexts: { trace: { trace_id: "t", span_id: "s", data: { "url.full": page } } },
    });
    const span = options.beforeSendSpan({
      span_id: "c",
      trace_id: "t",
      start_timestamp: 0,
      data: { "url.full": page },
    });
    expect(JSON.stringify([crumb, error, transaction, span])).not.toContain(secret);
  });
});

describe("scrubTelemetryText", () => {
  const clean = "https://app.example.com/claim/setup";

  it.each([
    ["quoted", `failed to load "${page}"`, `failed to load "${clean}"`],
    ["single quoted", `href='${page}'`, `href='${clean}'`],
    ["in backticks", `\`${page}\``, `\`${clean}\``],
    ["parenthesized", `navigation (${page}) aborted`, `navigation (${clean}) aborted`],
    ["bracketed", `[${page}]`, `[${clean}]`],
    ["in braces", `{${page}}`, `{${clean}}`],
    ["after an equals sign", `next=${page}`, `next=${clean}`],
    ["a relative path after an equals sign", `href=/claim/setup#${secret}`, "href=/claim/setup"],
    ["a quoted relative path", `to "/claim/setup#${secret}"`, `to "/claim/setup"`],
    [
      "JSON-stringified text",
      JSON.stringify({ url: page, nested: [`/claim/setup#${secret}`] }),
      JSON.stringify({ url: clean, nested: ["/claim/setup"] }),
    ],
    [
      "a token-shaped query value",
      `GET (https://api.example.com/x?t=${secret}&page=2)`,
      `GET (https://api.example.com/x?t=${FILTERED_URL_VALUE}&page=2)`,
    ],
  ])("removes the secret from a URL %s", (_label, input, expected) => {
    expect(scrubTelemetryText(input)).toBe(expected);
  });

  it.each([
    ["a bare fragment in text", `copied #${secret} to the clipboard`, "copied  to the clipboard"],
    ["a named fragment value", `state #access_token=${secret}`, "state "],
    [
      "a URL cut at a bracket",
      `https://app.example.com/a_(b)#${secret}`,
      "https://app.example.com/a_(b)",
    ],
    ["a fragment after a bracket in prose", `(see #${secret})`, "(see )"],
    ["a fragment that is not token-shaped", "docs/setup#install", "docs/setup"],
    ["a fragment after a word", `error#${secret}`, "error"],
    ["a fragment holding a query", `/a#x?code=${secret}&b=1`, "/a"],
    ["a fragment after a query", `/a?page=2#${secret}`, "/a?page=2"],
    ["two marks in a row", `##${secret}`, ""],
  ])("drops every fragment: %s", (_label, input, expected) => {
    expect(scrubTelemetryText(input)).toBe(expected);
  });

  it.each([
    ["a lone mark before a space", "issue # 42"],
    ["a heading mark", "# heading"],
    ["a mark at the end", "see issue #"],
    ["a mark before a quote", 'value "#"'],
  ])("keeps %s", (_label, input) => {
    expect(scrubTelemetryText(input)).toBe(input);
  });

  it("drops an ordinary word after a mark, an accepted loss", () => {
    expect(scrubTelemetryText("fixed in issue #42 today")).toBe("fixed in issue  today");
  });

  it.each([
    "plain text without any URL",
    "Tom & Jerry, and/or a = b",
    `${"a long sentence of ordinary words ".repeat(400)}`,
    "and/or? see the docs for this",
  ])("keeps ordinary text intact: %s", (input) => {
    expect(scrubTelemetryText(input)).toBe(input);
  });

  it.each([
    "/keywords?slug=a-very-long-but-plain-article-slug-about-rank-tracking-tools&page=2",
    "state=?page=2&slug=a-very-long-but-plain-article-slug-about-rank-tracking",
    "/search?q=rank%20tracker%20tools%20for%20small%20business%20owners%20in%202026",
    "?flag&other&=&a==",
  ])("keeps ordinary query values: %s", (input) => {
    expect(scrubTelemetryText(input)).toBe(input);
  });

  // A standard base64 secret, percent-encoded as it travels in a query value.
  const encodedSecret = encodeURIComponent("Zq3m+P8vY2kLx/9sWt4bNc7RhJd1Fg5AeUo0iKyTpXw=");
  const longName = "n".repeat(500);

  it.each([
    ["after a non-URL character", `state=?code=${secret}`, `state=?code=${FILTERED_URL_VALUE}`],
    [
      "after an ampersand in prose",
      `(see ?a=1&token=${secret})`,
      `(see ?a=1&token=${FILTERED_URL_VALUE})`,
    ],
    [
      "in a string with only an ampersand",
      `a=1&token=${secret}`,
      `a=1&token=${FILTERED_URL_VALUE}`,
    ],
    ["after an HTML entity", `a=1&amp;token=${secret}`, `a=1&amp;token=${FILTERED_URL_VALUE}`],
    [
      "percent-encoded",
      `redirect ?t=${encodedSecret} failed`,
      `redirect ?t=${FILTERED_URL_VALUE} failed`,
    ],
    [
      "percent-encoded twice",
      `redirect ?t=${encodeURIComponent(encodedSecret)} failed`,
      `redirect ?t=${FILTERED_URL_VALUE} failed`,
    ],
    ["after a word", `error:?session_id=${secret}`, `error:?session_id=${FILTERED_URL_VALUE}`],
    ["after a 500 character name", `?${longName}=${secret}`, `?${longName}=${FILTERED_URL_VALUE}`],
    [
      "embedded after an equals sign",
      `next=/cb?code=${secret}`,
      `next=/cb?code=${FILTERED_URL_VALUE}`,
    ],
    [
      "behind a second query mark",
      `/a?next=/cb?code=${secret}`,
      `/a?next=/cb?code=${FILTERED_URL_VALUE}`,
    ],
    ["behind a second equals sign", `?a=b=${secret}`, `?a=${FILTERED_URL_VALUE}`],
    ["behind a prefix", `?a=x:${secret}`, `?a=${FILTERED_URL_VALUE}`],
    [
      "in an encoded nested URL",
      `?next=${encodeURIComponent(`/cb?code=${secret}`)}`,
      `?next=${FILTERED_URL_VALUE}`,
    ],
    ["with padding", `?t=${secret}==`, `?t=${FILTERED_URL_VALUE}`],
    ["in quotes", `"?t=${secret}"`, `"?t=${FILTERED_URL_VALUE}"`],
  ])("filters a token-shaped query value %s", (_label, input, expected) => {
    expect(scrubTelemetryText(input)).toBe(expected);
  });

  it("keeps a pair without an equals sign", () => {
    expect(scrubTelemetryText(`?${secret}`)).toBe(`?${secret}`);
  });

  it("scrubs a URL longer than any former bound", () => {
    const path = "segment/".repeat(2_000);
    const absolute = `https://app.example.com/${path}claim?token=${secret}&page=2#${secret}`;
    expect(scrubTelemetryText(`see ${absolute} now`)).toBe(
      `see https://app.example.com/${path}claim?token=${FILTERED_URL_VALUE}&page=2 now`,
    );
    const scheme = `${"x".repeat(100)}://app.example.com/a#${secret}`;
    expect(scrubTelemetryText(scheme)).toBe(`${"x".repeat(100)}://app.example.com/a`);
  });

  it("scrubs a relative path longer than any former bound", () => {
    const path = `/${"segment/".repeat(500)}claim`;
    expect(scrubTelemetryText(`to "${path}#${secret}"`)).toBe(`to "${path}"`);
    expect(scrubTelemetryText(`${path}?code=${secret}`)).toBe(`${path}?code=${FILTERED_URL_VALUE}`);
  });

  it("keeps a URL with neither a fragment nor a token as it is", () => {
    const url = `https://app.example.com/${"segment/".repeat(500)}a?page=2&sort=position`;
    expect(scrubTelemetryText(url)).toBe(url);
  });

  it("uses no regular expression in the module", () => {
    const source = readFileSync(new URL("./telemetry-url-scrub.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/RegExp|\.test\(|\.replace\(|\.match\(|\.search\(|\.split\(/);
  });
});

describe("scrubTelemetryText resource bounds", () => {
  const filler = (length: number) => "word ".repeat(Math.ceil(length / 5)).slice(0, length);

  it("processes a 1 MB adversarial string quickly and returns a bounded result", () => {
    const block = [
      "https".repeat(600),
      ":",
      "=/".repeat(1_500),
      " ",
      "?a=".repeat(700),
      "&".repeat(2_000),
      "#a".repeat(500),
      "%25".repeat(500),
      " ",
    ].join("");
    const input = block.repeat(Math.ceil(1_048_576 / block.length));
    expect(input.length).toBeGreaterThanOrEqual(1_048_576);
    const started = performance.now();
    const result = scrubTelemetryText(input);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(result.length).toBeLessThanOrEqual(MAX_SCRUB_TEXT_LENGTH + TRUNCATED_TEXT_MARKER.length);
    expect(result.endsWith(TRUNCATED_TEXT_MARKER)).toBe(true);
  });

  // Inputs at the length bound shaped against a scan that rereads text it has already passed.
  it.each([
    ["one long pair value", `?a=${"Ab1".repeat(5_400)}`],
    ["query marks with long names", `${`?${"n".repeat(500)}=x`.repeat(32)}`],
    ["pairs with no value", "&a".repeat(8_000)],
    ["equals signs after one mark", `?${"=".repeat(16_000)}`],
    ["escapes of the escape character", `?a=%${"25".repeat(8_000)}`],
    ["fragments with no terminator", "#a".repeat(8_000)],
    ["a run of scheme characters", `${"a".repeat(16_000)} ?`],
  ])("scans %s in linear time", (_label, input) => {
    expect(input.length).toBeLessThanOrEqual(MAX_SCRUB_TEXT_LENGTH);
    const started = performance.now();
    for (let round = 0; round < 10; round += 1) scrubTelemetryText(input);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("scrubs the kept part of a long string", () => {
    const input = `${filler(1_000)} state=?code=${secret} ${filler(MAX_SCRUB_TEXT_LENGTH)}`;
    const result = scrubTelemetryText(input);
    expect(result).toContain(`?code=${FILTERED_URL_VALUE}`);
    expect(result).not.toContain(secret);
    expect(result.endsWith(TRUNCATED_TEXT_MARKER)).toBe(true);
  });

  it("drops a token the cut would split instead of sending its first part", () => {
    const input = `${filler(MAX_SCRUB_TEXT_LENGTH - 20)} ${secret} ${filler(1_000)}`;
    const result = scrubTelemetryText(input);
    expect(result).not.toContain(secret.slice(0, 12));
    expect(result.endsWith(` ${TRUNCATED_TEXT_MARKER}`)).toBe(true);
  });

  it("keeps a string at the bound whole", () => {
    const input = filler(MAX_SCRUB_TEXT_LENGTH);
    expect(scrubTelemetryText(input)).toBe(input);
  });
});

describe("scrubTelemetryValue", () => {
  it("scrubs strings inside nested objects and arrays, keys included", () => {
    const value = {
      deep: { list: [{ url: page }, [`/claim/setup#${secret}`, [`see ${page}`]]] },
      [page]: 1,
    };
    const scrubbed = scrubTelemetryValue(value);
    expect(JSON.stringify(scrubbed)).not.toContain(secret);
    expect(scrubbed.deep.list[1]).toEqual([
      "/claim/setup",
      ["see https://app.example.com/claim/setup"],
    ]);
    expect(value.deep.list[0]).toEqual({ url: page });
  });

  it("replaces a payload past the depth bound instead of sending it unread", () => {
    let nested: unknown = page;
    for (let level = 0; level <= MAX_SCRUB_DEPTH + 2; level += 1) nested = { next: nested };
    const scrubbed = JSON.stringify(scrubTelemetryValue(nested));
    expect(scrubbed).not.toContain(secret);
    expect(scrubbed).toContain(FILTERED_URL_VALUE);
    expect(scrubbed).not.toContain("claim/setup");
  });

  it("replaces values past the size bound", () => {
    const list = Array.from({ length: MAX_SCRUB_VALUES + 5 }, () => "plain");
    const scrubbed = scrubTelemetryValue(list);
    expect(scrubbed[0]).toBe("plain");
    expect(scrubbed.at(-1)).toBe(FILTERED_URL_VALUE);
  });

  it("stops at a cycle", () => {
    const value: Record<string, unknown> = { url: page };
    value.self = value;
    const scrubbed = scrubTelemetryValue(value);
    expect(scrubbed.url).toBe("https://app.example.com/claim/setup");
    expect(scrubbed.self).toBe(FILTERED_URL_VALUE);
  });

  it("keeps a shared reference that is not a cycle", () => {
    const shared = { url: page };
    const scrubbed = scrubTelemetryValue({ a: shared, b: shared });
    expect(scrubbed.b).toEqual({ url: "https://app.example.com/claim/setup" });
  });
});

describe("Sentry payload scrubbing, whole event", () => {
  it("scrubs the exception value, message, extra, every context and stack frame paths", () => {
    const event: ErrorEvent = {
      type: undefined,
      message: `Navigation to ${page} failed`,
      exception: {
        values: [
          {
            type: "TypeError",
            value: `Failed to fetch "${page}"`,
            stacktrace: {
              frames: [
                {
                  filename: `https://app.example.com/_next/static/chunk.js#${secret}`,
                  abs_path: `https://app.example.com/_next/static/chunk.js?v=${secret}`,
                  function: "load",
                  vars: { location: { href: page } },
                },
              ],
            },
          },
        ],
      },
      extra: { state: { history: [page, { to: `/claim/setup#${secret}` }] } },
      contexts: {
        app_state: { location: page, steps: [{ href: page }] },
        trace: { trace_id: "t", span_id: "s", data: { nested: { "url.full": page } } },
      },
      breadcrumbs: [
        {
          category: "console",
          message: `opened "${page}"`,
          data: { arguments: ["opened", { href: page }, [`/claim#${secret}`]], logger: "console" },
        },
      ],
    };
    const scrubbed = scrubErrorEvent(event);
    expect(JSON.stringify(scrubbed)).not.toContain(secret);
    expect(scrubbed.message).toBe("Navigation to https://app.example.com/claim/setup failed");
    expect(scrubbed.exception?.values?.[0].value).toBe(
      'Failed to fetch "https://app.example.com/claim/setup"',
    );
    const frame = scrubbed.exception?.values?.[0].stacktrace?.frames?.[0];
    expect(frame?.filename).toBe("https://app.example.com/_next/static/chunk.js");
    expect(frame?.abs_path).toBe(
      `https://app.example.com/_next/static/chunk.js?v=${FILTERED_URL_VALUE}`,
    );
    expect(frame?.function).toBe("load");
  });

  it("scrubs every former bypass wherever it sits in an event", () => {
    const longPath = `/${"segment/".repeat(500)}claim`;
    const longUrl = `https://app.example.com${longPath}`;
    const longName = "n".repeat(500);
    const event: ErrorEvent = {
      type: undefined,
      message: `Navigation to ${longPath}#${secret} failed`,
      exception: {
        values: [
          {
            type: "Error",
            value: `bad state a=1&token=${secret}`,
            stacktrace: {
              frames: [
                { filename: `${longUrl}.js#${secret}`, abs_path: `${longUrl}.js?v=${secret}` },
              ],
            },
          },
        ],
      },
      extra: { list: [[{ text: `?${longName}=${secret}` }], [[`next=/cb?code=${secret}`]]] },
      contexts: {
        custom: { json: JSON.stringify({ href: `${longUrl}#${secret}`, list: [`[#${secret}]`] }) },
      },
    };
    const scrubbed = scrubErrorEvent(event);
    expect(JSON.stringify(scrubbed)).not.toContain(secret);
    expect(scrubbed.message).toBe(`Navigation to ${longPath} failed`);
    expect(scrubbed.exception?.values?.[0].value).toBe(`bad state a=1&token=${FILTERED_URL_VALUE}`);
    const frame = scrubbed.exception?.values?.[0].stacktrace?.frames?.[0];
    expect(frame?.filename).toBe(`${longUrl}.js`);
    expect(frame?.abs_path).toBe(`${longUrl}.js?v=${FILTERED_URL_VALUE}`);
    expect(scrubbed.extra).toEqual({
      list: [
        [{ text: `?${longName}=${FILTERED_URL_VALUE}` }],
        [[`next=/cb?code=${FILTERED_URL_VALUE}`]],
      ],
    });
    expect(scrubbed.contexts?.custom).toEqual({
      json: JSON.stringify({ href: longUrl, list: ["[]"] }),
    });
  });

  it("filters token-shaped values of an object or pair-list query string", () => {
    const asObject = scrubErrorEvent({
      type: undefined,
      request: { query_string: { token: secret, page: "2" } },
    } as ErrorEvent);
    expect(asObject.request?.query_string).toEqual({ token: FILTERED_URL_VALUE, page: "2" });
    const asPairs = scrubErrorEvent({
      type: undefined,
      request: { query_string: [["token", secret]] },
    } as ErrorEvent);
    expect(asPairs.request?.query_string).toEqual([["token", FILTERED_URL_VALUE]]);
    const asString = scrubErrorEvent({
      type: undefined,
      request: { query_string: `token=${secret}&page=2` },
    } as ErrorEvent);
    expect(asString.request?.query_string).toBe(`token=${FILTERED_URL_VALUE}&page=2`);
  });

  it("leaves class instances, such as SDK scope objects, as they are", () => {
    class Scope {
      url = page;
    }
    const scope = new Scope();
    const metadata = { capturedSpanScope: scope, spanCountBeforeProcessing: 2 };
    const scrubbed = scrubTransactionEvent({
      type: "transaction",
      sdkProcessingMetadata: metadata,
    });
    expect(scrubbed.sdkProcessingMetadata).toBe(metadata);
    expect(scrubbed.sdkProcessingMetadata.capturedSpanScope).toBe(scope);
    expect(scope.url).toBe(page);
  });

  it("scrubs nested span data and nested breadcrumb data", () => {
    const span = scrubSpan({
      span_id: "a",
      trace_id: "t",
      start_timestamp: 0,
      data: { request: { headers: [["referer", page]] } },
    });
    expect(JSON.stringify(span)).not.toContain(secret);
    const crumb = scrubBreadcrumb({ category: "xhr", data: { response: { next: page } } });
    expect(JSON.stringify(crumb)).not.toContain(secret);
  });

  it("scrubs a nested extra value through the wired browser hook", async () => {
    vi.resetModules();
    sdk.init.mockClear();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://example.com/1");
    const { errorReportingReady } = await import("@/instrumentation-client");
    await errorReportingReady;
    const options = sdk.init.mock.calls[0][0];
    const error = options.beforeSend({
      type: undefined,
      extra: { history: [{ href: page }] },
      exception: { values: [{ value: `at "${page}"` }] },
    });
    expect(JSON.stringify(error)).not.toContain(secret);
  });
});
