import type { ApiAnalyticsIdentity } from "@/lib/analytics/api-server";
import type { Actor } from "@/lib/auth/authorize";
import type { AppTokenPrincipal } from "./app-principal";
import type { AuthenticatedApiKey, PersonalTokenAuth } from "./auth";
import { ApiForbiddenError } from "./errors";
import type { ApiRequestOrigin } from "./request-origin";
import { errorResponse } from "./responses";
import type { ApiScope } from "./scope-policy";

export type NativeProjectAuth = {
  kind: "native_session";
  project: AuthenticatedApiKey["project"];
  scopes: readonly ApiScope[];
};
export type ApiProjectAuth = AuthenticatedApiKey | NativeProjectAuth;

export function projectScopes(auth: ApiProjectAuth): readonly ApiScope[] {
  return "apiKey" in auth ? auth.apiKey.scopes : auth.scopes;
}

export type ApiContext = {
  analyticsIdentity?: ApiAnalyticsIdentity;
  actor?: Actor;
  // User id when the request is authenticated by a personal token; null for
  // project keys (which carry no user identity). Used for audit attribution.
  actorId?: string | null;
  /** Set for a first-party app token: who asks, for work that outlives the request. */
  appPrincipal?: AppTokenPrincipal | null;
  auth: ApiProjectAuth;
  headers: Headers;
  instance: string;
  method: string;
  origin: ApiRequestOrigin;
  path: string[];
  req: Request;
  url: URL;
};

// Context for account-level routes (/me*, project collection) that only a
// personal token can reach; there is no single project in scope.
export type PersonalApiContext = {
  auth: PersonalTokenAuth;
  headers: Headers;
  instance: string;
  method: string;
  path: string[];
  req: Request;
  url: URL;
};

/**
 * Membership role the router resolved for the scoped project: the caller's own role for a
 * personal token, the creator's role capped at `admin` for a project key.
 */
export function actorProjectRole(ctx: Pick<ApiContext, "actor" | "auth">) {
  return ctx.actor?.memberships?.find((membership) => membership.projectId === ctx.auth.project.id)
    ?.role;
}

export function projectMatches(auth: Pick<AuthenticatedApiKey, "project">, projectId: string) {
  return projectId === auth.project.publicId;
}

export function forbidden(ctx: Pick<ApiContext, "headers" | "instance">, detail: string) {
  return errorResponse("forbidden", detail, 403, {
    headers: ctx.headers,
    instance: ctx.instance,
  });
}

export function notFound(ctx: Pick<ApiContext, "headers" | "instance">, detail: string) {
  return errorResponse("not_found", detail, 404, {
    headers: ctx.headers,
    instance: ctx.instance,
  });
}

export function requireApiActor(ctx: Pick<ApiContext, "actor">): Actor {
  if (!ctx.actor) throw new ApiForbiddenError("API actor is required.");
  return ctx.actor;
}

export function apiMutationContext(ctx: ApiContext) {
  return { actor: requireApiActor(ctx), auditActorId: ctx.actorId ?? null };
}
