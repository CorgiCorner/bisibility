// An encoded separator ends in a word character, so a word boundary misses nested URLs.
const CREATOR_PROFILE_IN_TEXT =
  /(?:(?<![\w-])|(?<=%(?:25){0,2}[a-f\d]{2}))sc-creator-profile(?::|%(?:25){0,2}3a)[^\s"'<>),;\]}]+/giu;
const DOMAIN_PREFIX = "sc-domain:";
export const GSC_CREATOR_PROFILE_PREFIX = "sc-creator-profile:";

const PLATFORM_NAMES = {
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube",
} as const;

export type GscPlatform = keyof typeof PLATFORM_NAMES;
export type GscPlatformProperty = { platform: GscPlatform; handle?: string };

export function isGscPlatform(value: unknown): value is GscPlatform {
  return typeof value === "string" && Object.hasOwn(PLATFORM_NAMES, value);
}

export function redactGscCreatorProfiles(text: string) {
  return text.replace(CREATOR_PROFILE_IN_TEXT, "sc-creator-profile:<redacted>");
}

export type GscProperty =
  | { kind: "domain"; domain: string; value: string }
  | { kind: "url-prefix"; url: URL; value: string }
  | { kind: "platform"; value: string };

export function hasGscCreatorProfilePrefix(raw: string) {
  return raw.trim().toLowerCase().startsWith(GSC_CREATOR_PROFILE_PREFIX);
}

function validDomain(domain: string) {
  return (
    domain.length <= 253 &&
    domain.includes(".") &&
    domain.split(".").every((label) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))
  );
}

function parseDomain(raw: string): GscProperty | null {
  const domain = raw.trim().replace(/\/$/, "").toLowerCase();
  return validDomain(domain) ? { domain, kind: "domain", value: DOMAIN_PREFIX + domain } : null;
}

function parseProfile(profile: string): GscProperty | null {
  const slash = profile.indexOf("/");
  if (slash < 0 || !validDomain(profile.slice(0, slash))) return null;
  const path = profile.slice(slash + 1);
  if (!path.split("/").some(Boolean) || /[?#"'<>),;\]}]/.test(path)) return null;
  // Keep the opaque identifier the Sites API returns, including its case and slashes.
  return { kind: "platform", value: GSC_CREATOR_PROFILE_PREFIX + profile };
}

export function parseGscProperty(raw: string, allowLegacyDomain = false): GscProperty | null {
  const value = raw.trim();
  if (value.toLowerCase().startsWith(DOMAIN_PREFIX)) {
    return parseDomain(value.slice(DOMAIN_PREFIX.length));
  }
  if (
    value.includes("\\") ||
    [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  )
    return null;
  if (hasGscCreatorProfilePrefix(value)) {
    return /\s/u.test(value) ? null : parseProfile(value.slice(GSC_CREATOR_PROFILE_PREFIX.length));
  }
  if (!/^https?:\/\/[^/]/i.test(value)) return allowLegacyDomain ? parseDomain(value) : null;

  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    return { kind: "url-prefix", url, value: url.href };
  } catch {
    return null;
  }
}

export function normalizeGscProperty(raw: string) {
  return parseGscProperty(raw, true)?.value ?? raw.trim();
}

export function gscPropertyLabel(property: GscProperty, details?: GscPlatformProperty) {
  if (property.kind === "domain") return property.domain;
  if (property.kind !== "platform") return property.value;
  const profile = property.value.slice(GSC_CREATOR_PROFILE_PREFIX.length);
  const [host, ...path] = profile.split("/");
  const inferred = host
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".")[0];
  const platform = details?.platform ?? (isGscPlatform(inferred) ? inferred : undefined);
  const handle = details?.handle || path.filter(Boolean).at(-1);
  return platform && handle ? `${PLATFORM_NAMES[platform]} · ${handle}` : profile;
}

export function gscWebsiteProperty(property: string | null | undefined) {
  return property && !hasGscCreatorProfilePrefix(property) ? property : null;
}
