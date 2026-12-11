import { canonicalLocaleUrlSegment } from "@/i18n/config";
import { unsupportedApiVersionResponse } from "@/lib/api/api-versions";
import { selfHostedRobotsTag } from "@/lib/deployment/crawl-control";
import {
  MANAGED_AUTHORIZATION_SERVER_ORIGIN,
  MANAGED_MCP_RESOURCE_ORIGIN,
  MANAGED_MCP_RESOURCE_URL,
} from "@/lib/deployment/mcp-origin-contract";
import {
  LAST_MARKET_COOKIE_OPTIONS,
  lastMarketCookieWrite,
} from "@/lib/markets/last-market-cookie";
import { appAnchorRedirect, legacyKeywordPathRedirect } from "@/lib/routing/app-route-redirects";
import { additionalAppSurfacePaths } from "@/lib/routing/app-surface-extension";
import {
  extendRequestHeaders,
  extendRequestRedirect,
  extendResponse,
} from "@/lib/routing/request-extension";
import { securityHeaders } from "@/lib/routing/security-headers";
import { unsupportedProbeResponse } from "@/lib/routing/unsupported-probe-path";
import { type NextRequest, NextResponse } from "next/server";
import { ACTIVITY_METHOD_HEADER } from "./lib/activity/request";
import {
  createMarkdownForRequest,
  markdownWordCount,
  shouldServeMarkdown,
  shouldVaryOnAccept,
} from "./lib/agent-ready/markdown-negotiation";
import { RETURN_TO_REQUEST_HEADER } from "./lib/auth/return-to";
import {
  authSessionCookieNames,
  SESSION_HINT_COOKIE,
  SESSION_HINT_COOKIE_OPTIONS,
} from "./lib/auth/session-hint";

const CANONICAL_APP_HOST = new URL(MANAGED_AUTHORIZATION_SERVER_ORIGIN).hostname;
const CANONICAL_MARKETING_HOST = new URL(MANAGED_MCP_RESOURCE_ORIGIN).hostname;
const REGIONAL_MCP_PATHS = new Set(["/api/mcp", "/.well-known/oauth-protected-resource/api/mcp"]);
// Served on whichever host was requested. Apple fetches the app-site association from each
// associated domain and does not follow redirects, so it must never be canonicalized.
const HOST_NEUTRAL_PATHS = new Set(["/api/mcp", "/.well-known/apple-app-site-association"]);
const REGIONAL_AUTH_METADATA_PATHS = new Set([
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
  "/.well-known/openid-configuration",
]);
const MARKETING_HOSTS = new Set([CANONICAL_MARKETING_HOST, "www.bisibility.com"]);
// API routes that apex marketing pages fetch from their own origin. A redirect to
// the regional host would turn those fetches into CORS failures; for the attribution
// sync that failure also left every consenting visitor retrying it for the page's life.
const APEX_PUBLIC_API_PATHS = new Set([
  "/api/v1/cost-estimate",
  "/api/private/billing/attribution",
]);
// Interactive and API routes stay in the regional cell; public surfaces use the apex.
const APP_SURFACE_PATHS = [
  "/api",
  "/activity",
  "/email/unsubscribe/notifications",
  "/app",
  "/cloud",
  "/install",
  "/invite",
  "/r",
  "/login",
  "/locale",
  "/oauth",
  "/onboarding",
  "/setup",
  "/two-factor",
  ...additionalAppSurfacePaths,
] as const;
function hasSessionCookie(request: NextRequest) {
  return authSessionCookieNames().some((name) => request.cookies.has(name));
}

function matchesPathSegment(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isSelfHostDeployment() {
  return process.env.DEPLOYMENT_MODE?.trim().toLowerCase() !== "cloud";
}

function normalizedHost(value: string | null) {
  const firstHost = value?.split(",", 1)[0]?.trim().toLowerCase() ?? "";
  return firstHost.replace(/:\d+$/, "");
}

function requestHost(request: NextRequest) {
  return normalizedHost(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host,
  );
}

function isAppSurface(pathname: string) {
  return APP_SURFACE_PATHS.some((path) => matchesPathSegment(pathname, path));
}

function regionalMcpResponse(request: NextRequest) {
  if (
    isSelfHostDeployment() ||
    requestHost(request) !== CANONICAL_APP_HOST ||
    !REGIONAL_MCP_PATHS.has(request.nextUrl.pathname)
  ) {
    return null;
  }

  const headers = {
    "Cache-Control": "no-store",
    Link: `<${MANAGED_MCP_RESOURCE_URL}>; rel="canonical"`,
  };
  if (request.method === "HEAD") {
    return new NextResponse(null, { headers, status: 421 });
  }

  return NextResponse.json(
    {
      canonical_resource: MANAGED_MCP_RESOURCE_URL,
      detail: `Hosted MCP is available only at ${MANAGED_MCP_RESOURCE_URL}.`,
      status: 421,
      title: "Misdirected MCP request",
      type: `https://${CANONICAL_MARKETING_HOST}/problems/misdirected-mcp-request`,
    },
    { headers, status: 421 },
  );
}

function canonicalSurfaceRedirect(request: NextRequest) {
  if (isSelfHostDeployment()) {
    return null;
  }

  // The advertised MCP transport is the apex URL. Keep it there so an
  // Authorization header never crosses hosts while following a redirect.
  if (HOST_NEUTRAL_PATHS.has(request.nextUrl.pathname)) {
    return null;
  }

  if (APEX_PUBLIC_API_PATHS.has(request.nextUrl.pathname)) {
    return null;
  }

  const host = requestHost(request);
  const appSurface = isAppSurface(request.nextUrl.pathname);
  const regionalAuthMetadata = REGIONAL_AUTH_METADATA_PATHS.has(request.nextUrl.pathname);
  const destinationHost = (() => {
    if (regionalAuthMetadata) {
      return MARKETING_HOSTS.has(host) ? CANONICAL_APP_HOST : null;
    }
    if (appSurface && MARKETING_HOSTS.has(host)) {
      return CANONICAL_APP_HOST;
    }
    if (
      !appSurface &&
      host === CANONICAL_APP_HOST &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return CANONICAL_MARKETING_HOST;
    }
    return null;
  })();

  if (!destinationHost) {
    return null;
  }

  const destination = request.nextUrl.clone();
  destination.protocol = "https:";
  destination.hostname = destinationHost;
  destination.port = "";
  return NextResponse.redirect(destination, 308);
}

// A locale prefix has exactly one canonical spelling: lowercase and language-only. Case variants
// and the internal locale code keep their inbound links alive as permanent redirects rather than
// competing with the canonical URL for the same content.
function localePrefixRedirect(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null;
  }

  const [, segment = "", ...rest] = request.nextUrl.pathname.split("/");
  const canonical = canonicalLocaleUrlSegment(segment);
  if (!canonical || canonical === segment) {
    return null;
  }

  const destination = request.nextUrl.clone();
  destination.pathname = rest.length === 0 ? `/${canonical}` : `/${canonical}/${rest.join("/")}`;
  return NextResponse.redirect(destination, 308);
}

function withAcceptVary(response: NextResponse) {
  const vary = response.headers.get("Vary");
  response.headers.set("Vary", vary ? `${vary}, Accept` : "Accept");
  return response;
}

function nextResponse(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  extendRequestHeaders(request, requestHeaders);
  requestHeaders.set(ACTIVITY_METHOD_HEADER, request.method.toUpperCase());
  requestHeaders.set(
    RETURN_TO_REQUEST_HEADER,
    `${request.nextUrl.pathname}${request.nextUrl.search}`,
  );
  return NextResponse.next({ request: { headers: requestHeaders } });
}

// Sync the client-readable auth hint with the httpOnly cookie for pre-hydration nav;
// emit Set-Cookie only when stale to keep steady-state responses cacheable.
function withResponsePolicies(request: NextRequest, response: NextResponse) {
  const authed = hasSessionCookie(request);
  const hint = request.cookies.get(SESSION_HINT_COOKIE)?.value;

  if (authed && hint !== "1") {
    response.cookies.set(SESSION_HINT_COOKIE, "1", SESSION_HINT_COOKIE_OPTIONS);
  } else if (!authed && hint !== undefined) {
    response.cookies.set(SESSION_HINT_COOKIE, "", { ...SESSION_HINT_COOKIE_OPTIONS, maxAge: 0 });
  }

  if (isSelfHostDeployment()) {
    const robotsTag = selfHostedRobotsTag();
    if (robotsTag) {
      response.headers.set("X-Robots-Tag", robotsTag);
    }
  }

  // A Server Component render cannot set a cookie, so the market level is recorded here, for
  // every response that renders a market route. It steers where LINKS point; it never decides
  // what a page shows, and it is emitted only when stale so the response stays cacheable.
  const lastMarket = lastMarketCookieWrite({
    method: request.method,
    pathname: request.nextUrl.pathname,
    readCookie: (name) => request.cookies.get(name)?.value,
  });
  if (lastMarket) {
    response.cookies.set(lastMarket.name, lastMarket.value, LAST_MARKET_COOKIE_OPTIONS);
  }

  return extendResponse(request, response);
}

export function proxy(request: NextRequest) {
  const unsupportedProbe = unsupportedProbeResponse(request.nextUrl.pathname);
  if (unsupportedProbe) {
    return unsupportedProbe;
  }

  if (matchesPathSegment(request.nextUrl.pathname, "/api/v1")) {
    const versionError = unsupportedApiVersionResponse(request);
    if (versionError) {
      return withResponsePolicies(request, versionError);
    }
  }

  const misdirectedMcp = regionalMcpResponse(request);
  if (misdirectedMcp) {
    return withResponsePolicies(request, misdirectedMcp);
  }

  const canonicalRedirect = canonicalSurfaceRedirect(request);
  if (canonicalRedirect) {
    return withResponsePolicies(request, canonicalRedirect);
  }

  const legacyRedirect = legacyKeywordPathRedirect(request);
  if (legacyRedirect) {
    return withResponsePolicies(request, legacyRedirect);
  }

  const localeRedirect = localePrefixRedirect(request);
  if (localeRedirect) {
    return withResponsePolicies(request, localeRedirect);
  }

  const extendedRedirect = extendRequestRedirect(request);
  if (extendedRedirect) {
    return withResponsePolicies(request, extendedRedirect);
  }

  const protectedPath =
    matchesPathSegment(request.nextUrl.pathname, "/app") ||
    matchesPathSegment(request.nextUrl.pathname, "/cloud") ||
    matchesPathSegment(request.nextUrl.pathname, "/onboarding");

  // Self-hosted routes reach their RSC layouts first so an empty installation can
  // redirect straight to /setup. Cloud keeps the existing cookie-first redirect.
  if (protectedPath && !isSelfHostDeployment() && !hasSessionCookie(request)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return withResponsePolicies(request, NextResponse.redirect(loginUrl));
  }

  const anchorRedirect = appAnchorRedirect(request);
  if (anchorRedirect) {
    return withResponsePolicies(request, anchorRedirect);
  }

  if (!shouldVaryOnAccept(request)) {
    return withResponsePolicies(request, nextResponse(request));
  }

  if (!shouldServeMarkdown(request)) {
    return withResponsePolicies(request, withAcceptVary(nextResponse(request)));
  }

  const markdown = createMarkdownForRequest(request);
  const body = markdown.endsWith("\n") ? markdown : `${markdown}\n`;
  return withResponsePolicies(
    request,
    withAcceptVary(
      new NextResponse(request.method === "HEAD" ? null : body, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "x-markdown-words": String(markdownWordCount(markdown)),
          ...securityHeaders,
        },
      }),
    ),
  );
}
export const config = {
  matcher: [
    "/.git/:path*",
    "/.env:extension(.*)",
    "/wp-admin/:path*",
    "/wp-content/:path*",
    "/app/:path*",
    "/onboarding/:path*",
    // Draft routes stream their own bounded request bodies. Next also matches the raw
    // pathname, so exclude percent-encoded spellings that resolve to the same routes.
    "/((?!(?:a|%61)(?:p|%70)(?:i|%69)(?:/|%2[fF])(?:v|%76)(?:1|%31)(?:/|%2[fF])(?:s|%73)(?:e|%65)(?:t|%74)(?:u|%75)(?:p|%70)(?:-|%2[dD])(?:d|%64)(?:r|%72)(?:a|%61)(?:f|%66)(?:t|%74)(?:s|%73)(?:(?:/|%2[fF])(?:c|%63)(?:u|%75)(?:r|%72)(?:r|%72)(?:e|%65)(?:n|%6[eE])(?:t|%74))?(?:/|%2[fF])?$|_next/static|_next/image|favicon.ico|.*\\.(?:avif|css|gif|ico|jpeg|jpg|js|map|png|svg|webp|xml)$).*)",
  ],
};
