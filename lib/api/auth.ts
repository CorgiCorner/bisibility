import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Role } from "@/lib/generated/prisma/client";
import { verifyApiKey } from "@/lib/providers/crypto";
import { effectiveApiKeyAccess } from "./key-creator";
import { authenticateAppOAuthToken, isOpaqueOAuthAccessToken } from "./oauth-app-auth";
import { type ApiScope, parseStoredApiScopes } from "./scope-policy";

const API_KEY_PREFIX_LENGTH = 21;

export const PROJECT_API_KEY_PREFIX = "bsb_key_";
export const PERSONAL_TOKEN_PREFIX = "bsb_pat_live_";
export const LEGACY_BEARER_PREFIXES = ["bsk_", "bsp_"] as const;

export type { ApiScope } from "./scope-policy";

export class ApiAuthError extends Error {
  readonly code = "unauthorized";
  readonly status = 401;

  constructor(message = "Invalid API key.") {
    super(message);
    this.name = "ApiAuthError";
  }
}

export type AuthenticatedApiKey = {
  apiKey: {
    id: string;
    name: string;
    prefix: string;
    projectId: string;
    scopes: readonly ApiScope[];
    /** Whose current project role caps this key; a key created through another key inherits it. */
    createdById?: string | null;
  };
  project: {
    createdAt: Date;
    domain: string | null;
    id: string;
    name: string;
    ownerId?: string;
    publicId: string;
    updatedAt: Date;
    writeMode?: string;
  };
};

type AuthenticatedProjectKey = AuthenticatedApiKey & { creatorRole: Role };
export type ProjectKeyAuth = AuthenticatedProjectKey & { kind: "project_key" };

export type MembershipFact = { projectId: string; role: Role };

/** Refresh token family of an app sign-in, plus the assistant scope of the presented token. */
export type AppTokenGrant = {
  assistant: boolean;
  authTime: Date;
  authorizationCodeId: string | null;
};

export type PersonalTokenAuth = {
  /** When the user last signed in for the app OAuth grant behind this token; app tokens only. */
  authTime?: Date | null;
  kind: "personal_token";
  memberships: readonly MembershipFact[];
  /** Sign-in behind a first-party app token; null when the token has no refresh token family. */
  appGrant?: AppTokenGrant | null;
  /** OAuth client id: from MCP token claims, or the first-party app client on /api/v1. */
  oauthClientId?: string;
  token: {
    id: string;
    name: string;
    prefix: string;
    publicId: string | null;
    scopes: readonly ApiScope[];
    userId: string;
  };
  user: {
    email: string;
    id: string;
    name: string;
    publicId: string | null;
    role?: Role | null;
  };
};

export type ApiAuth = PersonalTokenAuth | ProjectKeyAuth;

function bearerToken(req: Request) {
  const header = req.headers.get("authorization");
  if (!header) {
    throw new ApiAuthError("A bearer API key is required.");
  }

  const [scheme, token, extra] = header.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== "bearer" || !token || extra) {
    throw new ApiAuthError("A bearer API key is required.");
  }

  return token;
}

async function authenticatePersonalToken(rawKey: string): Promise<PersonalTokenAuth> {
  const candidates = await prisma.personalAccessToken.findMany({
    select: {
      expiresAt: true,
      hashedKey: true,
      id: true,
      name: true,
      prefix: true,
      publicId: true,
      revokedAt: true,
      scopes: true,
      user: {
        select: {
          deactivatedAt: true,
          email: true,
          id: true,
          memberships: { select: { projectId: true, role: true } },
          name: true,
          publicId: true,
          role: true,
        },
      },
      userId: true,
    },
    take: 10,
    where: { prefix: rawKey.slice(0, API_KEY_PREFIX_LENGTH) },
  });
  const token = candidates.find((candidate) => verifyApiKey(rawKey, candidate.hashedKey));

  if (!token || token.revokedAt) {
    throw new ApiAuthError();
  }
  if (token.expiresAt && token.expiresAt <= new Date()) {
    throw new ApiAuthError("Personal access token has expired.");
  }
  // A deactivated account keeps its token rows; the API must refuse them anyway.
  if (token.user.deactivatedAt) {
    throw new ApiAuthError("Account is deactivated.");
  }

  const scopes = parseStoredApiScopes(token.scopes);
  if (!scopes) throw new ApiAuthError();

  await prisma.personalAccessToken.update({
    data: { lastUsedAt: new Date() },
    select: { id: true },
    where: { id: token.id },
  });

  return {
    kind: "personal_token",
    memberships: token.user.memberships,
    token: {
      id: token.id,
      name: token.name,
      prefix: token.prefix,
      publicId: token.publicId,
      scopes,
      userId: token.userId,
    },
    user: {
      email: token.user.email,
      id: token.user.id,
      name: token.user.name,
      publicId: token.user.publicId,
      role: token.user.role,
    },
  };
}

export async function authenticateBearer(req: Request): Promise<ApiAuth> {
  const rawKey = bearerToken(req);
  if (rawKey.startsWith(PERSONAL_TOKEN_PREFIX)) {
    return authenticatePersonalToken(rawKey);
  }

  if (
    !rawKey.startsWith(PROJECT_API_KEY_PREFIX) &&
    !LEGACY_BEARER_PREFIXES.some((prefix) => rawKey.startsWith(prefix)) &&
    isOpaqueOAuthAccessToken(rawKey)
  ) {
    const appAuth = await authenticateAppOAuthToken(rawKey);
    if (!appAuth) throw new ApiAuthError("Invalid or expired access token.");
    return appAuth;
  }
  return { kind: "project_key", ...(await authenticateApiKey(req)) };
}

export async function authenticateApiKey(req: Request): Promise<AuthenticatedProjectKey> {
  const rawKey = bearerToken(req);
  if (!rawKey.startsWith(PROJECT_API_KEY_PREFIX)) {
    throw new ApiAuthError();
  }
  const candidates = await prisma.apiKey.findMany({
    select: {
      createdById: true,
      expiresAt: true,
      hashedKey: true,
      id: true,
      name: true,
      prefix: true,
      project: {
        select: {
          createdAt: true,
          domain: true,
          id: true,
          name: true,
          ownerId: true,
          publicId: true,
          updatedAt: true,
          writeMode: true,
        },
      },
      projectId: true,
      revokedAt: true,
      scopes: true,
    },
    take: 10,
    where: { prefix: rawKey.slice(0, API_KEY_PREFIX_LENGTH) },
  });
  const apiKey = candidates.find((candidate) => verifyApiKey(rawKey, candidate.hashedKey));

  if (!apiKey || apiKey.revokedAt) {
    throw new ApiAuthError();
  }
  if (apiKey.expiresAt && apiKey.expiresAt <= new Date()) {
    throw new ApiAuthError("API key has expired.");
  }

  const access = await effectiveApiKeyAccess(prisma, apiKey);
  if (!access) throw new ApiAuthError();
  const { creatorRole, scopes } = access;
  // The creator's role is read on every request: a lowered role lowers the key, a creator who
  // left the project leaves the key with no rights.
  if (!creatorRole || scopes.length === 0)
    throw new ApiAuthError(
      "The person who created this API key no longer has access to the project.",
    );

  await prisma.apiKey.update({
    data: { lastUsedAt: new Date() },
    select: { id: true },
    where: { id: apiKey.id },
  });

  return {
    creatorRole,
    apiKey: {
      id: apiKey.id,
      name: apiKey.name,
      prefix: apiKey.prefix,
      projectId: apiKey.projectId,
      scopes,
      createdById: apiKey.createdById,
    },
    project: apiKey.project,
  };
}
