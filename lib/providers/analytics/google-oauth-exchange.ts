import "server-only";

import {
  type GoogleOAuthFailureContext,
  GoogleOAuthInstallError,
} from "@/lib/integrations/google-oauth-failure";
import { decryptProviderCredentials } from "@/lib/providers/crypto";
import { exchangeGoogleCode, googleAccountEmail } from "./google-client";

/** Trades the consent code for a long-lived grant; each failure keeps its classified reason. */
export async function exchangeGoogleGrant(input: {
  code: string;
  failureContext: GoogleOAuthFailureContext;
  redirectUri: string;
  /** The project's current connection, the fallback when Google sends no new refresh token. */
  storedCredentials: string | null | undefined;
}): Promise<{ accountEmail: string | null; refreshToken: string }> {
  const { failureContext } = input;
  let exchanged: Awaited<ReturnType<typeof exchangeGoogleCode>>;
  try {
    exchanged = await exchangeGoogleCode(input.code, input.redirectUri);
  } catch (error) {
    throw new GoogleOAuthInstallError(
      "token_exchange",
      error instanceof Error ? error.message : "Google token exchange failed.",
      failureContext,
    );
  }
  let refreshToken = exchanged.refreshToken;
  if (refreshToken == null) {
    try {
      refreshToken = decryptProviderCredentials(input.storedCredentials).apiKey ?? null;
    } catch (error) {
      throw new GoogleOAuthInstallError(
        "credentials_decrypt",
        error instanceof Error ? error.message : "Stored Google credentials could not be read.",
        failureContext,
      );
    }
  }
  if (!refreshToken) {
    throw new GoogleOAuthInstallError(
      "no_refresh_token",
      "Google did not return a refresh token. Remove app access and reconnect.",
      failureContext,
    );
  }
  // The profile label is optional; a user-info failure must not discard a valid OAuth grant.
  let accountEmail: string | null = null;
  try {
    accountEmail = (await googleAccountEmail(exchanged.accessToken)) ?? null;
  } catch {
    accountEmail = null;
  }
  return { accountEmail, refreshToken };
}
