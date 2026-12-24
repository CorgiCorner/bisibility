import { track } from "@/lib/analytics/client";

/** The public slugs of the free tools. A registry test keeps this list complete. */
export const SEO_TOOL_IDS = [
  "google-ctr-calculator",
  "zero-click-search-calculator",
  "google-traffic-drop-calculator",
  "ai-overview-click-loss-calculator",
  "ai-visibility-sample-size-calculator",
  "ai-traffic-share-calculator",
  "ai-crawl-to-visit-calculator",
  "ai-visitor-value-calculator",
] as const;
export type SeoToolId = (typeof SEO_TOOL_IDS)[number];

export const SEO_TOOL_LINK_TARGETS = [...SEO_TOOL_IDS, "all-tools"] as const;
export const SEO_TOOL_LINK_SOURCES = ["header_menu", "mobile_menu"] as const;

export function seoToolId(slug: string): SeoToolId | undefined {
  return SEO_TOOL_IDS.find((id) => id === slug);
}

/** Records which menu link opened a tool. Unknown addresses are ignored, never sent. */
export function trackSeoToolLink(
  href: string,
  source: (typeof SEO_TOOL_LINK_SOURCES)[number],
): void {
  const slug = /\/tools(?:\/([^/?#]+))?\/?$/.exec(href);
  if (!slug) return;
  const tool = slug[1] === undefined ? "all-tools" : seoToolId(slug[1]);
  if (tool) track("seo_tool_opened", { tool, source });
}

/** Records that a visitor changed a tool. The typed values stay in the browser. */
export function trackSeoToolUsed(slug: string): void {
  const tool = seoToolId(slug);
  if (tool) track("seo_tool_used", { tool });
}
