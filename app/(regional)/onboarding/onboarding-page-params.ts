import { googleOAuthErrorKey } from "@/lib/integrations/google-oauth-copy";

export type OnboardingSearchParamValue = string | string[] | undefined;

export function paramValue(value: OnboardingSearchParamValue) {
  return Array.isArray(value) ? value[0] : value;
}

export function paramValues(value: OnboardingSearchParamValue) {
  return value ? (Array.isArray(value) ? value : [value]) : [];
}

export function gscCallbackSucceeded(
  params: Record<string, OnboardingSearchParamValue> | undefined,
) {
  return paramValue(params?.google) === "connected" && paramValue(params?.provider) === "gsc";
}

const GOOGLE_OAUTH_ERROR_MESSAGES = {
  actor_mismatch: "onboarding.errors.google.actorMismatch",
  credentials_decrypt: "onboarding.errors.google.credentialsDecrypt",
  google_denied: "onboarding.errors.google.denied",
  no_refresh_token: "onboarding.errors.google.noRefreshToken",
  state_cookie_mismatch: "onboarding.errors.google.stateExpired",
  state_expired: "onboarding.errors.google.stateExpired",
  store_failed: "onboarding.errors.google.storeFailed",
  token_exchange: "onboarding.errors.google.storeFailed",
  generic: "onboarding.errors.google.generic",
} as const;

export function googleOAuthErrorMessage(
  t: (
    key: (typeof GOOGLE_OAUTH_ERROR_MESSAGES)[keyof typeof GOOGLE_OAUTH_ERROR_MESSAGES],
  ) => string,
  reason: string | null | undefined,
) {
  return t(GOOGLE_OAUTH_ERROR_MESSAGES[googleOAuthErrorKey(reason)]);
}
