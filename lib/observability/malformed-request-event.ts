import type { ErrorEvent } from "@sentry/nextjs";

// Raised by Next only when the client-supplied Next-Router-State-Tree header fails to parse.
const ROUTER_STATE = "The router state header was sent but could not be parsed.";
// Raised by the runtime when a multipart body does not match its declared boundary.
const FORM_DATA = "Failed to parse body as FormData.";

function isApiPath(url: string | undefined) {
  if (!url) return true;
  try {
    const { pathname } = new URL(url, "http://localhost");
    return pathname === "/api" || pathname.startsWith("/api/");
  } catch {
    return true;
  }
}

/**
 * Request errors that only malformed client input can raise, before any application code runs.
 * Scanners replay forged Flight headers and multipart bodies against public pages, and each
 * probe otherwise opens a high-priority issue that no code change can resolve.
 *
 * A wrapped error is kept: once application code has caught and rethrown, it is ours to read.
 * So is a multipart failure on an API route, where a handler of ours chose to parse the body.
 */
export function isMalformedRequestEvent(event: Partial<ErrorEvent>): boolean {
  const exceptions = event.exception?.values ?? [];
  if (exceptions.length !== 1) return false;
  const [{ type, value }] = exceptions;
  if (type === "Error" && value === ROUTER_STATE) return true;
  return type === "TypeError" && value === FORM_DATA && !isApiPath(event.request?.url);
}
