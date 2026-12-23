import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { resolveOrganicRedirects } from "./dataforseo-organic-live";

const credentials = { login: "fixture", password: "fixture" };
const link = (index: number) => `https://www.google.com/goto?url=opaque-${index}`;
const page = (index: number) => `https://site-${index}.example.com/`;
const undecided = (): boolean => false;
const decided = (): boolean => true;
const items = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    rank_group: index + 1,
    type: "organic",
    url: link(index),
  }));

/** Answers a conversion request; `known` limits which links it can turn into a page. */
function converted(init: RequestInit, known: (index: number) => boolean = () => true) {
  const [{ goto_urls: urls }] = JSON.parse(String(init.body)) as [{ goto_urls: string[] }];
  const result = urls.map((url) => {
    const index = Number(url.split("-").at(-1));
    return { goto: url, url: known(index) ? page(index) : null };
  });
  return new Response(
    JSON.stringify({ status_code: 20000, tasks: [{ status_code: 20000, result }] }),
  );
}
const sentLinks = (fetch: ReturnType<typeof vi.fn>, call: number) =>
  JSON.parse(String(fetch.mock.calls[call]?.[1].body))[0].goto_urls;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("links of a paid live result", () => {
  it("asks for a whole first page in one request", async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => converted(init));
    vi.stubGlobal("fetch", fetch);
    const result = await resolveOrganicRedirects(items(10), credentials, {
      isDecided: undecided,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.retryable).toBe(false);
  });

  it("asks once more, only for the links still missing", async () => {
    const fetch = vi
      .fn()
      .mockImplementationOnce(async (_url, init) => converted(init, (index) => index !== 3))
      .mockImplementation(async (_url, init) => converted(init));
    vi.stubGlobal("fetch", fetch);
    const result = await resolveOrganicRedirects(items(5), credentials, {
      isDecided: undecided,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sentLinks(fetch, 1)).toEqual([link(3)]);
    expect(result.candidates.map((row) => (row as { url: string }).url)).toEqual(
      [0, 1, 2, 3, 4].map(page),
    );
  });

  it.each([
    ["stops after the second failure", { isDecided: undecided }, 2],
    ["stops when the result is already decided", { isDecided: decided }, 1],
    ["does not repeat for a preview", { isDecided: undecided, preview: true }, 1],
    ["does not repeat for callers that take what is there", {}, 1],
  ])("%s", async (_name, options, requests) => {
    const fetch = vi.fn(async () => new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const result = await resolveOrganicRedirects(items(5), credentials, options);
    expect(fetch).toHaveBeenCalledTimes(requests);
    expect(result.retryable).toBe(true);
  });

  it("waits longer than the 40 to 65 seconds a conversion takes", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => converted(init)),
    );
    await resolveOrganicRedirects(items(5), credentials, { isDecided: undecided });
    expect(timeout).toHaveBeenCalledWith(120_000);
  });
});
