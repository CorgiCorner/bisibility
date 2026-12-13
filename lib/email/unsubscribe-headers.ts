import { deploymentMode, isLocalDevelopmentDeployment } from "@/lib/deployment/deployment";
import type { EmailCategory } from "./types";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const UNSUBSCRIBE_HEADER_NAMES = new Set(["list-unsubscribe", "list-unsubscribe-post"]);

/** Removes one-click unsubscribe headers regardless of header casing. */
export function stripListUnsubscribeHeaders(
  headers?: Readonly<Record<string, string>>,
): Record<string, string> | undefined {
  if (!headers) return undefined;
  const filtered = Object.fromEntries(
    Object.entries(headers).filter(([name]) => !UNSUBSCRIBE_HEADER_NAMES.has(name.toLowerCase())),
  );
  return Object.keys(filtered).length > 0 ? filtered : undefined;
}

export function isLoopbackHttpUnsubscribeUrl(url: URL) {
  return (
    url.protocol === "http:" &&
    isLocalDevelopmentDeployment() &&
    deploymentMode() === "self-host" &&
    LOOPBACK_HOSTS.has(url.hostname)
  );
}

/**
 * Validates one-click unsubscribe URLs and returns canonical RFC 8058 headers for HTTPS URLs.
 * Local development self-host HTTP loopback URLs omit one-click headers per RFC 8058 section 3.1.
 */
export function resolveListUnsubscribeHeaders(
  listUnsubscribeUrl: string | undefined,
  category: EmailCategory,
  suppliedHeaders?: Readonly<Record<string, string>>,
): Record<string, string> | undefined {
  const stripped = stripListUnsubscribeHeaders(suppliedHeaders);
  if (listUnsubscribeUrl === undefined) return stripped;

  const url = new URL(listUnsubscribeUrl);
  if (category !== "bulk" || url.username || url.password || /[\s<>]/.test(listUnsubscribeUrl)) {
    throw new Error("Invalid list unsubscribe URL.");
  }
  const localHttp = isLoopbackHttpUnsubscribeUrl(url);
  if (url.protocol !== "https:" && !localHttp) {
    throw new Error("Invalid list unsubscribe URL.");
  }
  if (localHttp) return stripped;

  return {
    ...stripped,
    "List-Unsubscribe": `<${listUnsubscribeUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
