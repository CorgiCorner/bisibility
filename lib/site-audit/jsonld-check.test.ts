import { parse } from "parse5";
import { describe, expect, it } from "vitest";
import { inspectJsonLdScripts } from "./jsonld-check";

function collectElements(html: string) {
  const root = parse(html);
  const found: Array<Parameters<typeof inspectJsonLdScripts>[0][number]> = [];
  const queue: unknown[] = [root];
  while (queue.length) {
    const node = queue.pop() as { tagName?: string; childNodes?: unknown[] };
    if (node?.tagName) found.push(node as Parameters<typeof inspectJsonLdScripts>[0][number]);
    if (node?.childNodes) queue.push(...node.childNodes);
  }
  return found;
}

describe("inspectJsonLdScripts", () => {
  it("accepts valid Article and Organization JSON-LD", () => {
    const errors = inspectJsonLdScripts(
      collectElements(`
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Article",
            "headline": "SEO Audit Guide",
            "author": { "@type": "Person", "name": "Alex" }
          }
        </script>
      `),
    );
    expect(errors).toEqual([]);
  });

  it("reports invalid JSON syntax and missing Rich Results fields", () => {
    const syntaxErrors = inspectJsonLdScripts(
      collectElements(`<script type="application/ld+json">{bad json</script>`),
    );
    expect(syntaxErrors[0]).toMatch(/Invalid JSON/i);

    const productErrors = inspectJsonLdScripts(
      collectElements(`
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Product"
          }
        </script>
      `),
    );
    expect(productErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Product schema is missing required property "name"'),
        expect.stringContaining('Product schema requires "offers"'),
      ]),
    );
  });
});
