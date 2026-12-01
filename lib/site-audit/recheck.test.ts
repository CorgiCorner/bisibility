import { describe, expect, it, vi } from "vitest";
import { AuditOriginDeferredError } from "./fetch";
import { inspectHtml } from "./html";
import { checkSiteAuditFinding } from "./recheck";

const top = "https://example.com/";
const linked = "https://example.com/missing";
const founding = inspectHtml(
  {
    html: '<a href="/missing">Old link</a>',
    url: top,
    status: 200,
    headers: new Headers({ "content-type": "text/html" }),
    responseTimeMs: 1,
  },
  top,
).page;
const resolveHost = async () => [{ address: "93.184.216.34", family: 4 }];

function transport(source: string, targetStatus = 404) {
  const fetch = vi.fn(async (input: URL | RequestInfo) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
    return new Response(url === top ? source : "Target", {
      status: url === top ? 200 : targetStatus,
      headers: { "content-type": "text/html" },
    });
  });
  return { resolveHost, fetch: fetch as typeof globalThis.fetch, requests: fetch };
}

describe("site audit finding recheck", () => {
  it("counts no rechecked pages when only robots.txt was requested", async () => {
    const runtime = transport("<title>Source</title>");
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "example.com",
        rule: "missing_title",
        finding: { page: founding, brokenLinks: [] },
      },
      {
        ...runtime,
        reserveRequest: async ({ url }) => {
          if (url.pathname !== "/robots.txt") throw new AuditOriginDeferredError();
          return { cooldown: async () => undefined, release: async () => undefined };
        },
      },
    );
    expect(result).toMatchObject({ state: "not_checked", pages: 0, requests: 1 });
  });
  it("looks at both the source page and the previous broken target before verifying removal", async () => {
    const runtime = transport('<a href="/replacement">Replacement</a>');
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "example.com",
        rule: "broken_internal_link",
        finding: { page: founding, brokenLinks: [{ url: linked, status: 404 }] },
      },
      runtime,
    );
    expect(result).toMatchObject({
      state: "fixed",
      observedStatus: 200,
      targets: [{ url: linked, status: 404 }],
    });
    expect(runtime.requests.mock.calls.map(([url]) => String(url))).toEqual([
      `${top}robots.txt`,
      top,
      linked,
    ]);
  });

  it("does not mark a fix when the source link list could be incomplete", async () => {
    const links = Array.from(
      { length: 201 },
      (_, index) => `<a href="/post-${index}">Post</a>`,
    ).join("");
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "example.com",
        rule: "broken_internal_link",
        finding: { page: founding, brokenLinks: [{ url: linked, status: 404 }] },
      },
      transport(links),
    );
    expect(result.state).toBe("not_checked");
  });

  it("stops before fetching linked targets once the lease is revoked", async () => {
    const runtime = transport('<a href="/missing">Original</a>');
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "example.com",
        rule: "broken_internal_link",
        finding: { page: founding, brokenLinks: [{ url: linked, status: 404 }] },
      },
      runtime,
      { hasLease: async () => !runtime.requests.mock.calls.some(([url]) => String(url) === top) },
    );
    expect(result).toMatchObject({ state: "not_checked", pages: 1, targets: [] });
    expect(runtime.requests.mock.calls.map(([url]) => String(url))).toEqual([
      `${top}robots.txt`,
      top,
    ]);
  });

  it("keeps a finding present when the original link still points to an error", async () => {
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "example.com",
        rule: "broken_internal_link",
        finding: { page: founding, brokenLinks: [{ url: linked, status: 404 }] },
      },
      transport('<a href="/missing#part">Original</a>'),
    );
    expect(result).toMatchObject({ state: "present", targets: [{ url: linked, status: 404 }] });
  });

  it("keeps untested broken targets from being marked as fixed", async () => {
    const runtime = transport("<title>Source</title>", 200);
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "example.com",
        rule: "broken_internal_link",
        finding: {
          page: founding,
          brokenLinks: Array.from({ length: 11 }, (_, index) => ({
            url: `${top}missing-${index}`,
            status: 404,
          })),
        },
      },
      runtime,
    );
    expect(result).toMatchObject({ state: "not_checked" });
    expect(result.targets).toHaveLength(10);
  });

  it("checks a title using the same HTML rule without touching other URLs", async () => {
    const runtime = transport('<title>Restored title</title><a href="/missing">Unrelated</a>');
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "example.com",
        rule: "missing_title",
        finding: { page: founding, brokenLinks: [] },
      },
      runtime,
    );
    expect(result).toMatchObject({ state: "fixed", observedStatus: 200 });
    expect(runtime.requests).toHaveBeenCalledTimes(2);
  });

  it("returns not checked without fetching if the previous finding is outside the project", async () => {
    const runtime = transport("");
    const result = await checkSiteAuditFinding(
      {
        projectDomain: "new-project.example",
        rule: "fetch_failed",
        finding: { page: founding, brokenLinks: [] },
      },
      runtime,
    );
    expect(result.state).toBe("not_checked");
    expect(runtime.requests).not.toHaveBeenCalled();
  });
});
