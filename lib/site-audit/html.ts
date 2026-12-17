import { type DefaultTreeAdapterMap, parse } from "parse5";
import { inspectJsonLdScripts } from "./jsonld-check";
import type { SiteAuditIssue, SiteAuditPage } from "./schema";
import { isAuditDocumentUrl, sameOriginAuditUrl } from "./target";

type Node = DefaultTreeAdapterMap["node"];
const HREFLANG_RE = /^(?:x-default|[a-z]{2,3}(?:-[a-z0-9]{2,8})*)$/i;

function elements(root: Node) {
  const found: DefaultTreeAdapterMap["element"][] = [];
  const queue: Node[] = [root];
  while (queue.length && found.length < 15_000) {
    const node = queue.pop();
    if (!node) break;
    if ("tagName" in node) found.push(node);
    if ("childNodes" in node)
      for (let index = node.childNodes.length - 1; index >= 0; index--)
        queue.push(node.childNodes[index]);
  }
  return found;
}

function attribute(node: DefaultTreeAdapterMap["element"], name: string) {
  const lower = name.toLowerCase();
  return node.attrs.find((attr) => attr.name.toLowerCase() === lower)?.value ?? null;
}

function text(root: Node): string {
  const queue = [root];
  const parts: string[] = [];
  let length = 0;
  while (queue.length && length < 2000) {
    const node = queue.pop();
    if (!node) break;
    if ("tagName" in node && (node.tagName === "script" || node.tagName === "style")) continue;
    if ("value" in node) {
      parts.push(node.value);
      length += node.value.length;
    }
    if ("childNodes" in node)
      for (let index = node.childNodes.length - 1; index >= 0; index--)
        queue.push(node.childNodes[index]);
  }
  return parts.join(" ");
}

function clean(value: string | null, limit = 400) {
  return value?.replace(/\s+/g, " ").trim().slice(0, limit) || null;
}

function documentBase(nodes: DefaultTreeAdapterMap["element"][], fallback: URL) {
  const node = nodes.find(
    (element) => element.tagName === "base" && attribute(element, "href") !== null,
  );
  if (!node) return fallback;
  try {
    const base = new URL(attribute(node, "href") ?? "", fallback);
    return ["http:", "https:"].includes(base.protocol) ? base : fallback;
  } catch {
    return fallback;
  }
}

function normalizeComparableUrl(raw: string, base: URL): string | null {
  try {
    const parsed = new URL(raw, base);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    parsed.hash = "";
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function inspectHtml(
  input: {
    html: string;
    url: string;
    status: number;
    headers: Headers;
    responseTimeMs: number;
    initialStatus?: number | null;
    redirectHops?: number;
    httpToHttps?: boolean;
  },
  requestedUrl: string,
) {
  const nodes = elements(parse(input.html));
  const url = new URL(input.url);
  const base = documentBase(nodes, url);
  const meta = (name: string) =>
    nodes.find(
      (node) => node.tagName === "meta" && attribute(node, "name")?.toLowerCase() === name,
    );
  const title = clean(text(nodes.find((node) => node.tagName === "title") ?? parse("")), 200);
  const descriptionNode = meta("description");
  const description = clean(descriptionNode ? attribute(descriptionNode, "content") : null, 320);
  const canonicalNode = nodes.find(
    (node) =>
      node.tagName === "link" &&
      attribute(node, "rel")?.toLowerCase().split(/\s+/).includes("canonical"),
  );
  const canonical = clean(canonicalNode ? attribute(canonicalNode, "href") : null, 512);
  const directives = [
    input.headers.get("x-robots-tag"),
    ...nodes
      .filter(
        (node) => node.tagName === "meta" && attribute(node, "name")?.toLowerCase() === "robots",
      )
      .map((node) => attribute(node, "content")),
  ]
    .filter(Boolean)
    .join(", ");
  const robots = clean(directives, 200);
  const noindex = /\b(noindex|none)\b/i.test(directives);
  const headings = nodes.filter((node) => /^h[1-6]$/.test(node.tagName));
  const h1Count = headings.filter((node) => node.tagName === "h1").length;
  const images = nodes.filter((node) => node.tagName === "img");
  // An empty alt is valid for decorative images; an absent attribute is an issue.
  const missingAltCount = images.filter((node) => attribute(node, "alt") === null).length;

  const anchorNodes = nodes.filter((node) => node.tagName === "a");
  const hrefs: string[] = [];
  let externalLinkCount = 0;
  let internalLinkCount = 0;
  let nofollowInternalLinkCount = 0;
  for (const node of anchorNodes) {
    const href = attribute(node, "href");
    if (href === null) continue;
    hrefs.push(href);
    try {
      const linked = new URL(href, base);
      if (!["http:", "https:"].includes(linked.protocol)) continue;
      if (linked.origin === url.origin) {
        internalLinkCount++;
        const rel = attribute(node, "rel")?.toLowerCase().split(/\s+/) ?? [];
        if (rel.includes("nofollow")) nofollowInternalLinkCount++;
      } else {
        externalLinkCount++;
      }
    } catch {
      /* Invalid links are excluded from the crawl. */
    }
  }
  const documentLinks = [
    ...new Set(
      hrefs
        .map((href) => sameOriginAuditUrl(href, base, url.origin))
        .filter((linked): linked is URL => !!linked && isAuditDocumentUrl(linked))
        .map((linked) => linked.href),
    ),
  ];

  const hreflangs: Array<{ lang: string; url: string }> = [];
  let hasInvalidHreflang = false;
  for (const node of nodes) {
    if (node.tagName !== "link") continue;
    const rel = attribute(node, "rel")?.toLowerCase().split(/\s+/) ?? [];
    if (!rel.includes("alternate")) continue;
    const lang = attribute(node, "hreflang")?.trim();
    if (!lang) continue;
    const rawHref = attribute(node, "href")?.trim() ?? "";
    const resolved = normalizeComparableUrl(rawHref, base);
    if (!HREFLANG_RE.test(lang) || !resolved) {
      hasInvalidHreflang = true;
    } else if (hreflangs.length < 30) {
      hreflangs.push({ lang: lang.toLowerCase(), url: resolved });
    }
  }

  const issues: SiteAuditIssue[] = [];
  const add = (code: string, severity: SiteAuditIssue["severity"], message: string) => {
    if (issues.length < 30) issues.push({ code, severity, message: message.slice(0, 400) });
  };

  if (input.status >= 400) add("http_error", "error", `HTTP ${input.status}`);
  const redirectHops = input.redirectHops ?? 0;
  if (redirectHops > 0) {
    if (input.httpToHttps) {
      add("http_to_https_redirect", "info", "URL redirects from HTTP to HTTPS.");
    } else {
      add(
        "redirect_3xx",
        "warning",
        `URL returned a 3xx redirect (${input.initialStatus ?? 301}).`,
      );
    }
    if (redirectHops >= 2) {
      add(
        "redirect_chain",
        "warning",
        `${redirectHops} redirect hops before the final destination.`,
      );
    }
  }

  const isHtml = input.headers.get("content-type")?.toLowerCase().includes("text/html") ?? false;
  if (!isHtml) add("non_html", "info", "Response is not HTML; on-page checks are unavailable.");
  if (isHtml && input.status !== 429 && input.status < 400) {
    if (!title) add("missing_title", "warning", "Title is missing.");
    else if (title.length > 60)
      add("title_too_long", "warning", `Title is ${title.length} characters (recommended <= 60).`);
    else if (title.length < 15)
      add("title_too_short", "info", `Title is ${title.length} characters (recommended >= 15).`);

    if (!description) add("missing_description", "warning", "Meta description is missing.");
    else if (description.length > 160)
      add(
        "description_too_long",
        "info",
        `Meta description is ${description.length} characters (recommended <= 160).`,
      );

    if (h1Count !== 1) add("h1_count", "warning", `${h1Count} H1 headings; expected one.`);
    if (missingAltCount)
      add("missing_image_alt", "warning", `${missingAltCount} images have no alt attribute.`);
    if (noindex) add("noindex", "info", "Robots directives disallow indexing.");

    if (!canonical && !noindex) add("missing_canonical", "info", "Canonical link tag is missing.");
    if (canonical) {
      const resolvedCanonical = normalizeComparableUrl(canonical, base);
      const comparableFinal = normalizeComparableUrl(input.url, base);
      if (!resolvedCanonical || (comparableFinal && resolvedCanonical !== comparableFinal)) {
        add("canonical_mismatch", "warning", "Canonical URL points to a different address.");
      }
    }
    if (nofollowInternalLinkCount > 0) {
      add(
        "nofollow_internal_link",
        "info",
        `${nofollowInternalLinkCount} internal links carry rel="nofollow".`,
      );
    }
    if (hasInvalidHreflang) {
      add("hreflang_invalid", "warning", "Page contains an invalid hreflang annotation.");
    }
    const jsonLdErrors = inspectJsonLdScripts(nodes);
    if (jsonLdErrors.length > 0) {
      add("invalid_json_ld", "warning", jsonLdErrors[0]);
    }
  }

  const page: SiteAuditPage = {
    url: requestedUrl,
    finalUrl: input.url,
    status: input.status,
    ...(input.initialStatus !== undefined ? { initialStatus: input.initialStatus } : {}),
    ...(redirectHops > 0 ? { redirectHops } : {}),
    ...(input.httpToHttps ? { httpToHttps: true } : {}),
    responseTimeMs: input.responseTimeMs,
    title,
    description,
    canonical,
    headings: headings.slice(0, 5).map((node) => ({
      level: Number(node.tagName.slice(1)),
      text: clean(text(node), 160) ?? "",
    })),
    h1Count,
    indexable: isHtml && input.status >= 200 && input.status < 300 && !noindex,
    robots,
    internalLinkCount,
    externalLinkCount,
    ...(nofollowInternalLinkCount > 0 ? { nofollowInternalLinkCount } : {}),
    internalLinks: documentLinks.slice(0, 100),
    ...(hreflangs.length > 0 ? { hreflangs } : {}),
    imageCount: images.length,
    missingAltCount,
    issues,
  };

  const canDiscover = isHtml && input.status < 400;
  const discoveryTruncated = canDiscover && (nodes.length >= 15_000 || documentLinks.length > 200);
  return {
    page,
    discovered: canDiscover ? documentLinks.slice(0, 200) : [],
    discoveryTruncated,
    discoveryComplete: canDiscover && !discoveryTruncated,
  };
}
