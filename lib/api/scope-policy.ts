export const API_SCOPE_VALUES = ["admin", "read", "write"] as const;

export type ApiScope = (typeof API_SCOPE_VALUES)[number];

export const API_SCOPE_ORDER = ["read", "write", "admin"] as const satisfies readonly ApiScope[];

const SCOPE_RANK = {
  admin: 3,
  read: 1,
  write: 2,
} as const satisfies Record<ApiScope, number>;

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === "string" && API_SCOPE_VALUES.includes(value as ApiScope);
}

export function apiScopeRank(scope: ApiScope) {
  return SCOPE_RANK[scope];
}

export function hasApiScope(scopes: readonly ApiScope[], required: ApiScope) {
  return scopes.some((scope) => apiScopeRank(scope) >= apiScopeRank(required));
}

export function scopesForTier(scope: ApiScope): ApiScope[] {
  return API_SCOPE_ORDER.filter((candidate) => apiScopeRank(candidate) <= apiScopeRank(scope));
}

export function tierFromScopes(scopes: readonly string[]): ApiScope {
  if (scopes.includes("admin")) return "admin";
  if (scopes.includes("write")) return "write";
  return "read";
}

export function grantedApiScopes(scopes: readonly string[]): readonly ApiScope[] {
  const tier = [...API_SCOPE_ORDER].reverse().find((scope) => scopes.includes(scope));
  return tier ? scopesForTier(tier) : [];
}

/**
 * API scopes for a first-party app OAuth token. `api:*` never maps to `admin`, and the
 * generic `read`/`write`/`admin` OAuth scopes are deliberately ignored here.
 */
export function firstPartyAppApiScopes(scopes: readonly string[]): readonly ApiScope[] {
  if (scopes.includes("api:write")) return scopesForTier("write");
  if (scopes.includes("api:read")) return scopesForTier("read");
  return [];
}

/**
 * Operations the app offers although their declared scope is admin, which app tokens never hold.
 * The role check still applies: proving a domain needs a project owner or admin. Personal tokens
 * and project keys keep the declared scope.
 */
export const APP_WRITE_OPERATIONS: ReadonlySet<string> = new Set([
  "checkDomainVerification",
  "deleteMe",
  "getDomainVerification",
  "issueDomainVerification",
]);

/** Stored credentials must never gain permissions from malformed or missing scopes. */
export function parseStoredApiScopes(value: unknown): readonly ApiScope[] | null {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isApiScope)) return null;
  return value;
}
