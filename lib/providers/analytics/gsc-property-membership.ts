import { hasGscCreatorProfilePrefix, parseGscProperty } from "./gsc-property";

export class GscPropertyUrlError extends Error {
  readonly code = "url_outside_property";
  constructor(
    message = "URL must be a valid HTTP(S) URL within the project's connected Search Console property.",
  ) {
    super(message);
    this.name = "GscPropertyUrlError";
  }
}

export class GscPlatformPropertyError extends Error {
  readonly code = "platform_property";

  constructor() {
    super("This operation requires a website property in Search Console.");
    this.name = "GscPlatformPropertyError";
  }
}

function httpUrl(value: string) {
  try {
    const unsafe = [...value].some(
      (char) => char === "\\" || char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127,
    );
    if (unsafe || !/^https?:\/\/[^/]/i.test(value)) return null;
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}

export function gscPropertyContainsUrl(rawProperty: string, rawUrl: string): boolean {
  const property = parseGscProperty(rawProperty, true);
  const url = httpUrl(rawUrl);
  if (!url || !property || property.kind === "platform") return false;
  if (property.kind === "domain") {
    return url.hostname === property.domain || url.hostname.endsWith(`.${property.domain}`);
  }
  return url.origin === property.url.origin && url.href.startsWith(property.value);
}

export function assertGscPropertyUrl(property: string, url: string) {
  if (!gscPropertyContainsUrl(property, url)) throw new GscPropertyUrlError();
}

// A website-only operation without a URL still needs a valid website property.
export function assertGscProperty(property: string) {
  if (hasGscCreatorProfilePrefix(property)) throw new GscPlatformPropertyError();
  if (!parseGscProperty(property, true)) throw new GscPropertyUrlError();
}
