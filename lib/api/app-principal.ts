import "server-only";

import { ASSISTANT_OAUTH_SCOPE, isFirstPartyApiOAuthClient } from "@/lib/auth/oauth-policy";
import { prisma } from "@/lib/db/prisma";
import type { Role } from "@/lib/generated/prisma/client";
import type { PersonalTokenAuth } from "./auth";
import { effectiveScopes, scopesForRole } from "./personal-scope";
import {
  type ApiScope,
  apiScopeRank,
  firstPartyAppApiScopes,
  scopesForTier,
  tierFromScopes,
} from "./scope-policy";

/**
 * A person signed in to the first-party app, identified by the refresh token family of that
 * sign-in. Access tokens and refresh tokens rotate; the family lasts until sign-out, revocation or
 * account deletion. Native sign-in creates no consent row, so consent is not part of the identity.
 */
export type AppTokenPrincipal = {
  kind: "app_token";
  userId: string;
  clientId: string;
  /** Sign-in time, carried unchanged through every rotation. */
  authTime: Date;
  authorizationCodeId: string | null;
  /** Scopes of the token that started the work; later steps never exceed them. */
  scopes: readonly ApiScope[];
};
export type NativeSessionPrincipal = { kind: "native_session"; userId: string; sessionId: string };
export type ProjectPrincipal = NativeSessionPrincipal | AppTokenPrincipal;

/** Rotation replaces the refresh token in two writes; the family is alive between them. */
const ROTATION_GAP_MS = 10_000;

export function appTokenPrincipal(auth: PersonalTokenAuth): AppTokenPrincipal | null {
  if (!auth.appGrant || !auth.oauthClientId || !isFirstPartyApiOAuthClient(auth.oauthClientId))
    return null;
  return {
    authorizationCodeId: auth.appGrant.authorizationCodeId,
    authTime: auth.appGrant.authTime,
    clientId: auth.oauthClientId,
    kind: "app_token",
    scopes: auth.token.scopes,
    userId: auth.user.id,
  };
}

/**
 * Scopes the app sign-in still holds, or null once it ended: signed out, revoked, expired, the
 * client disabled, the account deactivated or deleted, or the assistant scope gone.
 */
export async function liveAppScopes(
  principal: AppTokenPrincipal,
  now = new Date(),
): Promise<readonly ApiScope[] | null> {
  if (!isFirstPartyApiOAuthClient(principal.clientId)) return null;
  const family = await prisma.oauthRefreshToken.findMany({
    select: {
      client: { select: { disabled: true } },
      expiresAt: true,
      revoked: true,
      rotatedAt: true,
      scopes: true,
    },
    where: {
      authorizationCodeId: principal.authorizationCodeId,
      authTime: principal.authTime,
      clientId: principal.clientId,
      user: { deactivatedAt: null },
      userId: principal.userId,
    },
  });
  if (family.some((token) => token.client.disabled || (token.revoked && !token.rotatedAt)))
    return null;
  const token =
    family.find((item) => !item.revoked && item.expiresAt > now) ??
    family.find(
      (item) => item.rotatedAt && now.getTime() - item.rotatedAt.getTime() <= ROTATION_GAP_MS,
    );
  if (!token?.scopes.includes(ASSISTANT_OAUTH_SCOPE)) return null;
  const granted = firstPartyAppApiScopes(token.scopes);
  if (!granted.length || !principal.scopes.length) return null;
  const tiers = [tierFromScopes(granted), tierFromScopes(principal.scopes)];
  return scopesForTier(apiScopeRank(tiers[0]) <= apiScopeRank(tiers[1]) ? tiers[0] : tiers[1]);
}

/** Current scopes of an app sign-in, null once it ended, undefined for a browser session. */
export async function principalTokenScopes(principal: ProjectPrincipal) {
  return principal.kind === "app_token" ? liveAppScopes(principal) : undefined;
}

/** What this caller may do in a project: the role for a browser session, role and token for the app. */
export async function principalScopes(
  principal: ProjectPrincipal,
  role: Role,
): Promise<readonly ApiScope[] | null> {
  if (principal.kind === "native_session") return principal.sessionId ? scopesForRole(role) : null;
  const live = await liveAppScopes(principal);
  return live ? effectiveScopes(live, role) : null;
}
