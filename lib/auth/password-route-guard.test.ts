import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { DISABLED_PASSWORD_PATHS, isDisabledPasswordRequest } from "./password-route-guard";

describe("isDisabledPasswordRequest", () => {
  it.each([...DISABLED_PASSWORD_PATHS])("refuses %s", (path) => {
    expect(isDisabledPasswordRequest(path, {})).toBe(true);
  });

  it("refuses a password reset code request through the generic code route", () => {
    expect(
      isDisabledPasswordRequest("/email-otp/send-verification-otp", {
        email: "user@example.com",
        type: "forget-password",
      }),
    ).toBe(true);
  });

  it.each(["sign-in", "email-verification", "change-email"])(
    "keeps %s codes on the generic code route",
    (type) => {
      expect(
        isDisabledPasswordRequest("/email-otp/send-verification-otp", {
          email: "user@example.com",
          type,
        }),
      ).toBe(false);
    },
  );

  it.each(["/sign-in/email-otp", "/get-session", "/change-email", "/two-factor/verify-totp"])(
    "leaves %s to its own checks",
    (path) => {
      expect(isDisabledPasswordRequest(path, undefined)).toBe(false);
    },
  );
});
