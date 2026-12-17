import { describe, expect, it } from "vitest";
import { inspectHtml } from "./html";

const headers = new Headers({ "content-type": "text/html" });

function runInspect(
  html: string,
  overrides: Partial<Parameters<typeof inspectHtml>[0]> = {},
  requestedUrl = "https://example.com/page",
) {
  return inspectHtml(
    {
      html,
      url: "https://example.com/page",
      status: 200,
      headers,
      responseTimeMs: 25,
      ...overrides,
    },
    requestedUrl,
  );
}

describe("site audit Ahrefs-parity HTML rules", () => {
  it("flags HTTP->HTTPS redirect vs generic 3xx redirect and redirect chains", () => {
    const httpToHttps = runInspect(
      "<title>Valid title with enough chars</title><meta name='description' content='Description'><link rel='canonical' href='https://example.com/page'><h1>Hi</h1>",
      {
        initialStatus: 301,
        redirectHops: 1,
        httpToHttps: true,
      },
      "http://example.com/page",
    );
    expect(httpToHttps.page.issues.map((i) => i.code)).toContain("http_to_https_redirect");
    expect(httpToHttps.page.issues.map((i) => i.code)).not.toContain("redirect_3xx");

    const chain = runInspect("<h1>Chain</h1>", {
      initialStatus: 302,
      redirectHops: 2,
      httpToHttps: false,
    });
    expect(chain.page.issues.map((i) => i.code)).toEqual(
      expect.arrayContaining(["redirect_3xx", "redirect_chain"]),
    );
  });

  it("flags canonical mismatch vs missing canonical, title length bounds, description length, nofollow internal links, and invalid hreflang", () => {
    const longTitle = "A".repeat(68);
    const longDesc = "B".repeat(165);
    const html = `
      <title>${longTitle}</title>
      <meta name="description" content="${longDesc}">
      <link rel="canonical" href="/other">
      <link rel="alternate" hreflang="en_invalid" href="/en">
      <link rel="alternate" hreflang="pl-PL" href="/pl">
      <h1>Heading</h1>
      <a href="/internal" rel="nofollow">Nofollow link</a>
    `;
    const res = runInspect(html);
    const codes = res.page.issues.map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "title_too_long",
        "description_too_long",
        "canonical_mismatch",
        "nofollow_internal_link",
        "hreflang_invalid",
      ]),
    );
    expect(res.page.nofollowInternalLinkCount).toBe(1);
    expect(res.page.hreflangs).toEqual([{ lang: "pl-pl", url: "https://example.com/pl" }]);
  });

  it("allows trailing slash difference on canonical and detects short titles and missing canonical", () => {
    const matchingTrailing = runInspect(
      `<title>Short</title><meta name="description" content="Valid description"><link rel="canonical" href="https://example.com/page/"><h1>OK</h1>`,
    );
    expect(matchingTrailing.page.issues.map((i) => i.code)).toContain("title_too_short");
    expect(matchingTrailing.page.issues.map((i) => i.code)).not.toContain("canonical_mismatch");

    const noCanonical = runInspect(
      `<title>Title with sufficient length</title><meta name="description" content="Desc"><h1>OK</h1>`,
    );
    expect(noCanonical.page.issues.map((i) => i.code)).toContain("missing_canonical");
  });
});
