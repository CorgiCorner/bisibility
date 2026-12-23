import { withPracticeRequest } from "@/lib/achievements/api";
import "server-only";

import type { Actor } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { isProjectReadOnly, ProjectReadOnlyError } from "@/lib/deployment/project-write-mode";
import { accountRouteExtensionPolicy } from "./account-route-extension";
import { handleAccountRequest } from "./account-router";
import { isAccountRoute, isPersonalTokenOnlyRoute } from "./account-routes";
import { recordApiAction, recordApiSeen } from "./activity";
import { apiAdmissionErrorDetails } from "./admission-error-details";
import { requestAnalyticsIdentity } from "./analytics-context";
import { unsupportedApiVersionResponse } from "./api-versions";
import { appTokenPrincipal } from "./app-principal";
import { assistantAccessRefusal, skipsIdempotencyKey } from "./assistant-access";
import { type ApiAuth, ApiAuthError, type AuthenticatedApiKey, authenticateBearer } from "./auth";
import type { ApiContext } from "./context";
import { handleDiscovery } from "./discovery-router";
import { errorFromUnknown } from "./error-mapper";
import { scopeToEnforce } from "./estimate-only-scope";
import { withIdempotency } from "./idempotency";
import { projectApiKeyRole } from "./key-creator";
import { isOauthExchangeRequest } from "./oauth-exchange-request";
import { operationPolicyForRequest } from "./operation-policy";
import { resolvePersonalProjectScope } from "./personal-scope";
import { checkRateLimit, rateLimitExceeded } from "./ratelimit";
import { appRequiredScope, recentAppAuthenticationResponse } from "./recent-auth";
import { apiRequestOrigin } from "./request-origin";
import { hasScope } from "./request-scope";
import { errorResponse, methodNotAllowed, routeNotFound } from "./responses";
import { recordApiResultReceipt } from "./result-receipt";
import { dispatchRoute } from "./routes";

type RouteContext = {
  params?: Promise<{ path?: string[] }> | { path?: string[] };
};

type AuthResult = { auth: ApiAuth; headers: Headers } | { response: Response };
type PreauthenticatedApiRequest = { auth: ApiAuth; headers?: Headers };
type AnonymousLimitResult = { headers: Headers } | { response: Response };

const methods = ["DELETE", "GET", "PATCH", "POST", "PUT"] as const;

function instance(url: URL) {
  return `urn:bisibility:api:v1:${url.pathname}`;
}

async function pathFromContext(context?: RouteContext) {
  const params = await context?.params;
  return params?.path ?? [];
}

async function limitAnonymous(req: Request): Promise<AnonymousLimitResult> {
  const limit = await checkRateLimit(req, { kind: "anonymous" });
  return limit.success ? { headers: limit.headers } : { response: rateLimitExceeded(limit) };
}

async function requireAuth(req: Request, mcp: boolean): Promise<AuthResult> {
  try {
    const auth = await authenticateBearer(req);
    recordApiSeen(auth, mcp);
    const identity =
      auth.kind === "personal_token"
        ? ({ id: auth.token.id, kind: "personal-token", ownerId: auth.user.id } as const)
        : ({ id: auth.apiKey.id, kind: "api-key", ownerId: auth.project.ownerId } as const);
    const limit = await checkRateLimit(req, identity);
    return limit.success
      ? { auth, headers: limit.headers }
      : { response: rateLimitExceeded(limit) };
  } catch (error) {
    if (!(error instanceof ApiAuthError)) {
      throw error;
    }
    const limited = await limitAnonymous(req);
    if ("response" in limited) {
      return { response: limited.response };
    }

    return {
      response: errorResponse("unauthorized", error.message, 401, {
        headers: limited.headers,
        instance: instance(new URL(req.url)),
      }),
    };
  }
}

function projectReadOnlyResponse(headers: Headers, url: URL) {
  return errorResponse("project_read_only", new ProjectReadOnlyError().message, 423, {
    headers,
    instance: instance(url),
  });
}

function isProjectCollectionCreate(method: string, path: string[]) {
  return method === "POST" && path[0] === "projects" && path.length === 1;
}

function projectCreateForbiddenResponse(headers: Headers, url: URL) {
  return errorResponse("forbidden", "Project-scoped API keys cannot create projects.", 403, {
    headers,
    instance: instance(url),
  });
}

async function dispatchApiRequest(
  req: Request,
  contextOrPath?: RouteContext | string[],
  preauthenticated?: PreauthenticatedApiRequest,
  mcp = false,
) {
  const path = Array.isArray(contextOrPath) ? contextOrPath : await pathFromContext(contextOrPath);
  const method = req.method.toUpperCase();
  const url = new URL(req.url);
  const versionError = unsupportedApiVersionResponse(req);
  if (versionError) return versionError;
  if (!methods.includes(method as (typeof methods)[number])) {
    return methodNotAllowed(methods, { instance: instance(url) });
  }
  if (method === "GET") {
    const discovery = await handleDiscovery(req, path, preauthenticated !== undefined);
    if (discovery) {
      return discovery;
    }
  }
  if (isOauthExchangeRequest(method, path, req)) {
    const limited = await limitAnonymous(req);
    if ("response" in limited) {
      return limited.response;
    }
    return import("./tokens").then((routes) =>
      routes.exchangeOauthToken(req, url, { headers: limited.headers, instance: instance(url) }),
    );
  }
  const declaredOperation =
    operationPolicyForRequest(method, path) ?? accountRouteExtensionPolicy(method, path);

  const authResult = preauthenticated
    ? { auth: preauthenticated.auth, headers: preauthenticated.headers ?? new Headers() }
    : await requireAuth(req, mcp);
  if ("response" in authResult) {
    return authResult.response;
  }

  const { auth } = authResult;
  const activity = recordApiSeen(auth, mcp);
  if (auth.kind === "project_key" && isPersonalTokenOnlyRoute(path)) {
    return errorResponse("not_found", "This route requires a personal access token.", 404, {
      headers: authResult.headers,
      instance: instance(url),
    });
  }
  if (!declaredOperation) {
    return routeNotFound({ headers: authResult.headers, instance: instance(url) });
  }
  const assistantRefusal = assistantAccessRefusal(auth, declaredOperation, {
    headers: authResult.headers,
    instance: instance(url),
  });
  if (assistantRefusal) return assistantRefusal;
  const reauth = recentAppAuthenticationResponse(auth, method, path, authResult.headers, url);
  if (reauth) return reauth;
  const operationScope = await scopeToEnforce(declaredOperation, req, url);
  const requiredScope = appRequiredScope(auth, declaredOperation.operationId, operationScope);
  if (method === "GET" && path[0] === "locations" && path[1] === "search" && path.length === 2) {
    const scopes = auth.kind === "personal_token" ? auth.token.scopes : auth.apiKey.scopes;
    if (!hasScope(scopes, requiredScope)) {
      return errorResponse("forbidden", "API key scope does not allow this operation.", 403, {
        headers: authResult.headers,
        instance: instance(url),
      });
    }
    try {
      return await import("./locations").then((routes) =>
        routes.searchApiLocations({ headers: authResult.headers, url }),
      );
    } catch (error) {
      return errorFromUnknown(error, authResult.headers, url);
    }
  }
  let actorId: string | null = null;
  let actor: Actor;
  let projectAuth: AuthenticatedApiKey;

  if (auth.kind === "personal_token") {
    actorId = auth.user.id;
    if (isAccountRoute(path)) {
      return withPracticeRequest({ actorId, req, url }, declaredOperation.operationId, () =>
        handleAccountRequest({
          allowed: hasScope(auth.token.scopes, requiredScope),
          auth,
          headers: authResult.headers,
          method,
          onSuccess: () => recordApiAction(activity, method, declaredOperation, operationScope),
          path,
          req,
          url,
        }),
      );
    }
    const resolved = await resolvePersonalProjectScope(req, url, path, auth, {
      headers: authResult.headers,
      instance: instance(url),
    });
    if ("response" in resolved) {
      return resolved.response;
    }
    projectAuth = resolved.auth;
    actor = {
      id: auth.user.id,
      memberships: [{ projectId: resolved.auth.project.id, role: resolved.role }],
    };
  } else {
    projectAuth = auth;
    // Project keys never exceed the admin tier: owner-only operations need an owner's PAT.
    actor = {
      id: auth.project.ownerId ?? auth.apiKey.id,
      memberships: [{ projectId: auth.project.id, role: projectApiKeyRole(auth.creatorRole) }],
    };
  }

  const { capability } = declaredOperation;
  if (
    capability &&
    !canProjectAction(actor.memberships?.[0]?.role, capability.action, capability.resourceType)
  ) {
    return errorResponse("forbidden", "Your project role does not allow this operation.", 403, {
      headers: authResult.headers,
      instance: instance(url),
    });
  }

  if (!hasScope(projectAuth.apiKey.scopes, requiredScope)) {
    return errorResponse("forbidden", "API key scope does not allow this operation.", 403, {
      headers: authResult.headers,
      instance: instance(url),
    });
  }
  if (auth.kind === "project_key" && isProjectCollectionCreate(method, path)) {
    return projectCreateForbiddenResponse(authResult.headers, url);
  }
  if (
    declaredOperation.projectAccess === "write" &&
    isProjectReadOnly(projectAuth.project.writeMode)
  ) {
    return projectReadOnlyResponse(authResult.headers, url);
  }

  const ctx: ApiContext = {
    analyticsIdentity: requestAnalyticsIdentity(auth, projectAuth.project.publicId, req.headers),
    appPrincipal: auth.kind === "personal_token" ? appTokenPrincipal(auth) : null,
    actor,
    actorId,
    auth: projectAuth,
    headers: authResult.headers,
    instance: instance(url),
    method,
    origin: apiRequestOrigin(auth, req.headers),
    path,
    req,
    url,
  };
  const execute = async () => {
    try {
      const response = await withPracticeRequest(ctx, declaredOperation.operationId, () =>
        dispatchRoute(ctx, declaredOperation.operationId),
      );
      if (response?.ok) {
        recordApiAction(activity, method, declaredOperation, operationScope);
        const recipientId = actorId ?? projectAuth.project.ownerId ?? null;
        recordApiResultReceipt(response, recipientId, mcp);
      }
      return response ?? routeNotFound({ headers: ctx.headers, instance: ctx.instance });
    } catch (error) {
      const details = await apiAdmissionErrorDetails(error, ctx);
      return errorFromUnknown(error, ctx.headers, url, details);
    }
  };

  return method === "GET" || skipsIdempotencyKey(declaredOperation.operationId)
    ? execute()
    : withIdempotency(
        {
          apiKeyId: projectAuth.apiKey.id,
          headers: authResult.headers,
          method,
          pathname: url.pathname,
          req,
          fingerprintBody: declaredOperation.operationId === "createModelPlaygroundRun",
        },
        execute,
      );
}

export function handleApiRequest(
  req: Request,
  contextOrPath?: RouteContext | string[],
  mcp = false,
) {
  return dispatchApiRequest(req, contextOrPath, undefined, mcp);
}

export function handleMcpPreauthenticatedApiRequest(
  req: Request,
  path: string[],
  preauthenticated: PreauthenticatedApiRequest,
) {
  return dispatchApiRequest(req, path, preauthenticated, true);
}
