import "server-only";
import { type ApiScope, firstPartyAppApiScopes } from "./scope-policy";

type AppSignInWhere = {
  clientId: string;
  expiresAt: { gt: Date };
  revoked: null;
  userId: string;
};
/** Exact reads, so a transaction client and a narrow port both fit. */
export type AppSignInReader = {
  oauthClient: {
    findUnique(input: {
      where: { clientId: string };
      select: { disabled: true; scopes: true };
    }): Promise<{ disabled: boolean | null; scopes: unknown } | null>;
  };
  oauthRefreshToken: {
    findMany(input: {
      where: AppSignInWhere;
      select: { scopes: true };
    }): Promise<Array<{ scopes: string[] }>>;
  };
};

/**
 * What the first-party app may still do for this person, read again after the request was
 * authenticated: its registration is enabled and at least one sign-in is neither revoked nor
 * expired. A consent row proves nothing here, because Sign in with Apple never writes one, and
 * the app holds `api:*` scopes that the generic scope checks ignore on purpose. Never `admin`.
 */
export async function liveAppSignInScopes(
  db: AppSignInReader,
  app: { clientId: string; userId: string },
  now = new Date(),
): Promise<readonly ApiScope[]> {
  const client = await db.oauthClient.findUnique({
    where: { clientId: app.clientId },
    select: { disabled: true, scopes: true },
  });
  if (!client || client.disabled || !Array.isArray(client.scopes)) return [];
  const registered = firstPartyAppApiScopes(client.scopes);
  const signIns = await db.oauthRefreshToken.findMany({
    where: { clientId: app.clientId, expiresAt: { gt: now }, revoked: null, userId: app.userId },
    select: { scopes: true },
  });
  const granted = firstPartyAppApiScopes(signIns.flatMap(({ scopes }) => scopes));
  return registered.filter((scope) => granted.includes(scope));
}
