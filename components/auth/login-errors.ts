import { EMAIL_CAPACITY_EXHAUSTED } from "@/lib/auth/signin-capacity-types";

function errorCodes(error: unknown) {
  if (!error || typeof error !== "object") return [];
  const typed = error as { body?: { code?: unknown }; code?: unknown; message?: unknown };
  return [typed.code, typed.message, typed.body?.code];
}

export type AuthErrorMessages = {
  accountInactive: string;
  emailUnavailable: string;
  fallback: string;
  methodUnavailable: string;
  providerEmailUnavailable: string;
  providerEmailUnverified: string;
  providerProfileUnavailable: string;
  sessionBlocked: string;
};

const messageKeyByKnownSocialError = {
  ACCOUNT_DEACTIVATED: "accountInactive",
  EMAIL_NOT_CONFIGURED: "emailUnavailable",
  EMAIL_NOT_VERIFIED: "providerEmailUnverified",
  FAILED_TO_GET_USER_INFO: "providerProfileUnavailable",
  PROVIDER_NOT_FOUND: "methodUnavailable",
  SESSION_CREATION_BLOCKED: "sessionBlocked",
  USER_EMAIL_NOT_FOUND: "providerEmailUnavailable",
} as const satisfies Record<string, keyof AuthErrorMessages>;

/**
 * Maps known Better Auth social-sign-in codes to caller-scoped catalog values.
 * Upstream text is deliberately not rendered: an unknown code can contain provider diagnostics,
 * while known user-facing states must not fall through as English framework messages.
 */
export function authErrorMessage(error: unknown, messages: AuthErrorMessages) {
  for (const value of errorCodes(error)) {
    if (typeof value !== "string") continue;
    const key =
      messageKeyByKnownSocialError[
        value.toUpperCase() as keyof typeof messageKeyByKnownSocialError
      ];
    if (key) return messages[key];
  }

  return messages.fallback;
}

export function isSessionCreationBlocked(error: unknown) {
  return errorCodes(error).some(
    (value) =>
      typeof value === "string" &&
      ["ACCOUNT_DEACTIVATED", "SESSION_CREATION_BLOCKED"].includes(value.toUpperCase()),
  );
}

export function isEmailCapacityError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const typed = error as { code?: unknown; message?: unknown };
  return [typed.code, typed.message].some(
    (value) => typeof value === "string" && value.toLowerCase() === EMAIL_CAPACITY_EXHAUSTED,
  );
}

export type OtpRequestFailureReason =
  | "delivery_failed"
  | "email_capacity"
  | "email_not_configured"
  | "rate_limited"
  | "verification_failed";

export function classifyOtpRequestFailure(
  code: string | undefined,
  messages: {
    deliveryFailed: string;
    emailUnavailable: string;
    rateLimited: string;
    verificationFailed: string;
  },
): { capacityMiss?: "email"; formError?: string; reason: OtpRequestFailureReason } {
  if (isEmailCapacityError({ code })) return { capacityMiss: "email", reason: "email_capacity" };
  if (code === "verification_failed") {
    return { formError: messages.verificationFailed, reason: "verification_failed" };
  }
  if (code === "rate_limited") return { formError: messages.rateLimited, reason: "rate_limited" };
  if (code === "EMAIL_NOT_CONFIGURED") {
    return { formError: messages.emailUnavailable, reason: "email_not_configured" };
  }
  return { formError: messages.deliveryFailed, reason: "delivery_failed" };
}

export function resendOtpErrorMessage(
  code: string | undefined,
  messages: {
    capacity: string;
    emailUnavailable: string;
    failed: string;
    rateLimited: string;
    verificationFailed: string;
  },
) {
  if (code === "verification_failed") return messages.verificationFailed;
  if (code === "rate_limited") return messages.rateLimited;
  if (code === "capacity_exhausted") return messages.capacity;
  if (code === "EMAIL_NOT_CONFIGURED") return messages.emailUnavailable;
  return messages.failed;
}
