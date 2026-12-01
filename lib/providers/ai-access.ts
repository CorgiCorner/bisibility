import type { ProviderErrorCode } from "./provider-error-code";

/**
 * DataForSEO answers "this account cannot use this API" with HTTP 403 or with the
 * account-restricted envelope/task status codes the rank adapters already map to
 * provider_account_restricted:
 * - 40104 "Account not verified." (fixture: lib/rank-check/queued-cost-recovery.postgres.test.ts;
 *   mapped in lib/providers/serp/dataforseo-client.ts),
 * - 40201 restricted account status (mapped in lib/providers/serp/dataforseo.ts and
 *   lib/providers/account-health/dataforseo.ts).
 * No other status codes are claimed as access refusals.
 */
export const AI_ACCESS_REFUSED_STATUS_CODES: ReadonlySet<number> = new Set([40104, 40201]);

/** Failure code for an account that cannot use the AI Optimization / LLM APIs. */
export const AI_ACCESS_REFUSED: ProviderErrorCode = "provider_account_restricted";

/** Provider status values (envelope or task level) that prove an access refusal. */
export function dataForSeoStatusCodes(value: unknown): number[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [];
  const envelope = value as { status_code?: unknown; tasks?: unknown };
  const codes: number[] = [];
  if (typeof envelope.status_code === "number") codes.push(envelope.status_code);
  if (Array.isArray(envelope.tasks))
    for (const task of envelope.tasks) {
      if (task === null || typeof task !== "object" || Array.isArray(task)) continue;
      const code = (task as { status_code?: unknown }).status_code;
      if (typeof code === "number") codes.push(code);
    }
  return codes;
}

export function aiProviderAccessRefused(input: {
  httpStatus?: number;
  codes: readonly (number | undefined)[];
}): boolean {
  if (input.httpStatus === 403) return true;
  return input.codes.some((code) => code !== undefined && AI_ACCESS_REFUSED_STATUS_CODES.has(code));
}

/**
 * True when no task in the envelope reports a positive cost. Only then does a refusal prove a zero
 * charge; a task that carries a cost keeps the ordinary receipt path so usage is never understated.
 */
export function refusalCarriesNoCost(value: unknown): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return true;
  const tasks = (value as { tasks?: unknown }).tasks;
  if (!Array.isArray(tasks)) return true;
  return tasks.every((task) => {
    if (task === null || typeof task !== "object" || Array.isArray(task)) return true;
    const cost = (task as { cost?: unknown }).cost;
    return cost === undefined || cost === null || cost === 0;
  });
}

/** Body-aware wrapper: HTTP 403 or any refusal code in a parsed DataForSEO envelope. */
export function aiAccessRefusal(httpStatus: number | undefined, body: unknown): boolean {
  return aiProviderAccessRefused({ httpStatus, codes: dataForSeoStatusCodes(body) });
}

/**
 * True for the stored evidence providerStatus of an access refusal: either the
 * classified reason or the raw provider status code the adapters document above.
 */
export function aiAccessRefusedProviderStatus(providerStatus: string | null | undefined): boolean {
  if (providerStatus === AI_ACCESS_REFUSED) return true;
  const code = Number(providerStatus);
  return Number.isInteger(code) && AI_ACCESS_REFUSED_STATUS_CODES.has(code);
}
