import "server-only";
import { type ProjectPrincipal, principalScopes } from "@/lib/api/app-principal";
import { ApiAuthError, authenticateBearer } from "@/lib/api/auth";
import { ApiForbiddenError, ApiNotFoundError } from "@/lib/api/errors";
import { projectApiKeyRole } from "@/lib/api/key-creator";
import { resolvePersonalProjectScope } from "@/lib/api/personal-scope";
import { requireApiPublicId } from "@/lib/api/public-id";
import { type ApiRequestOrigin, apiRequestOrigin } from "@/lib/api/request-origin";
import { type ApiScope, hasApiScope } from "@/lib/api/scope-policy";
import { type Action, authorize, type ResourceType } from "@/lib/auth/authorize";
import { requiredRoleFor } from "@/lib/auth/capabilities";
import { prisma } from "@/lib/db/prisma";
import { isProjectReadOnly, ProjectReadOnlyError } from "@/lib/deployment/project-write-mode";
import type { McpApiAuthorization } from "./rest-call";

export type ScheduleToolAuthorization = McpApiAuthorization | ProjectPrincipal;

async function scheduleIdentity(
  request: Request,
  projectId: string,
  authorization: ScheduleToolAuthorization,
) {
  if (
    typeof authorization !== "string" &&
    (authorization.kind === "native_session" || authorization.kind === "app_token")
  ) {
    const member = await prisma.membership.findFirst({
      where: {
        userId: authorization.userId,
        user: { deactivatedAt: null },
        project: { publicId: projectId },
      },
      select: {
        role: true,
        project: { select: { id: true, publicId: true, writeMode: true } },
      },
    });
    const scopes = member && (await principalScopes(authorization, member.role));
    if (!member || !scopes) throw new ApiNotFoundError("Project not found.");
    return {
      ...member,
      actorId: authorization.userId,
      credentialId: `assistant:${authorization.userId}`,
      origin: { surface: "app", source: "app", credentialId: null, credentialKind: null } as const,
      scopes,
    };
  }
  const auth =
    typeof authorization === "string" ? await authenticateBearer(request) : authorization;
  const origin: ApiRequestOrigin = apiRequestOrigin(auth, request.headers);
  if (auth.kind === "project_key") {
    if (auth.project.publicId !== projectId) throw new ApiNotFoundError("Project not found.");
    if (!auth.apiKey.createdById) throw new ApiAuthError();
    return {
      actorId: auth.apiKey.createdById,
      credentialId: auth.apiKey.id,
      origin,
      project: auth.project,
      role: projectApiKeyRole(auth.creatorRole),
      scopes: auth.apiKey.scopes,
    };
  }
  const resolved = await resolvePersonalProjectScope(
    request,
    new URL(request.url),
    ["projects", projectId],
    auth,
    { headers: new Headers(), instance: request.url },
  );
  if ("response" in resolved) throw new ApiNotFoundError("Project not found.");
  return {
    actorId: auth.user.id,
    credentialId: auth.token.id,
    origin,
    project: resolved.auth.project,
    role: resolved.role,
    scopes: resolved.auth.apiKey.scopes,
  };
}

export async function authorizeScheduleTool(
  request: Request,
  projectPublicId: unknown,
  authorization: ScheduleToolAuthorization,
  scope: ApiScope,
) {
  const projectId = requireApiPublicId(projectPublicId, "prj");
  const { actorId, credentialId, origin, project, role, scopes } = await scheduleIdentity(
    request,
    projectId,
    authorization,
  );
  if (!hasApiScope(scopes, scope))
    throw new ApiForbiddenError("API key scope does not allow this operation.");
  if (scope === "write" && isProjectReadOnly(project.writeMode)) throw new ProjectReadOnlyError();
  const actor = { id: actorId, memberships: [{ projectId: project.id, role }] };
  const requirePermission = (action: Action, type: ResourceType) => {
    if (
      origin.credentialKind === "project_key" &&
      requiredRoleFor(action, type) === "admin" &&
      !hasApiScope(scopes, "admin")
    )
      throw new ApiForbiddenError("API key scope does not allow this operation.");
    return authorize(actor, action, { projectId: project.id, type });
  };
  requirePermission(scope === "write" ? "update" : "read", "project");
  const reviewer =
    origin.credentialKind === "project_key" ? { projectKeyId: origin.credentialId } : actor;
  return { actor, credentialId, origin, project, requirePermission, reviewer };
}

export type ScheduleToolContext = Awaited<ReturnType<typeof authorizeScheduleTool>>;
