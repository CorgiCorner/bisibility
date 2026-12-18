import "server-only";

import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";

const OTP_SEND_PATH = "/email-otp/send-verification-otp";

// Sign-in has no passwords. Better Auth still mounts these routes, and the email-code reset
// creates a password account without ending the other sessions, so they stay unreachable.
export const DISABLED_PASSWORD_PATHS: ReadonlySet<string> = new Set([
  "/change-password",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/forget-password/email-otp",
  "/request-password-reset",
  "/reset-password",
]);

export function isDisabledPasswordRequest(path: string, body: unknown) {
  if (DISABLED_PASSWORD_PATHS.has(path)) return true;
  if (path !== OTP_SEND_PATH || !body || typeof body !== "object") return false;
  return (body as { type?: unknown }).type === "forget-password";
}

export function passwordRouteGuard(): BetterAuthPlugin {
  return {
    hooks: {
      before: [
        {
          handler: createAuthMiddleware(async () => {
            throw new APIError("NOT_FOUND", {
              code: "PASSWORD_AUTH_DISABLED",
              message: "Password sign-in is not available.",
            });
          }),
          matcher: (context) => isDisabledPasswordRequest(context.path ?? "", context.body),
        },
      ],
    },
    id: "password-route-guard",
  };
}
