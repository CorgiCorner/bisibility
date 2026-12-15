import { normalizeLandingPath } from "@/lib/search-insights/join";

function stripWww(host: string) {
  return host
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
}

function canonicalHost(domain: string): string | null {
  const cleaned = stripWww(
    domain
      .replace(/^[a-z][a-z\d+.-]*:\/\//i, "")
      .split("/")[0]
      ?.split("@")
      .pop() ?? "",
  );
  const host = cleaned.split(":")[0] ?? "";
  return host && !host.includes(" ") && host.includes(".") ? host : null;
}

/** Browser-safe host + canonical path matcher mirroring `pagePathForProject`. */
export function clientProjectPagePath(domain: string, rawUrlOrPath: string): string | null {
  const projectHost = canonicalHost(domain);
  const value = rawUrlOrPath.trim();
  if (!projectHost || !value) return null;
  if (value.startsWith("//") || /^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value.startsWith("//") ? `https:${value}` : value);
      if (parsed.username || parsed.password) return null;
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      if (stripWww(parsed.hostname) !== projectHost) return null;
      return normalizeLandingPath(parsed.href);
    } catch {
      return null;
    }
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) return null;
  return normalizeLandingPath(value);
}
