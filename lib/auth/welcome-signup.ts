import "server-only";

import { readConsentFromCookies, trackServerEvent } from "@/lib/analytics/server";
import { classifyCreatedAccount } from "@/lib/auth/account-classification-extension";
import { deploymentMode } from "@/lib/deployment/deployment";
import { publishWorkerIntent } from "@/lib/worker-intents/realtime";
import { onUserCreated } from "./signup-extension";

type CreatedUser = Record<string, unknown>;

export async function sendCloudWelcomeSequence(user: CreatedUser) {
  if (deploymentMode() !== "cloud") return;

  return { data: { ...user, welcomeFollowupRequestedAt: new Date() } };
}

export async function wakeCloudWelcomeSequenceWorker() {
  if (deploymentMode() !== "cloud") return;

  void publishWorkerIntent("welcome_followup")
    .then((result) => {
      if (!result.ok) console.error("[welcome] worker wake publish failed");
    })
    .catch(() => undefined);
}

type UserCreationContext = {
  params?: Record<string, unknown>;
  path?: string;
} | null;

export function signupMethodFromContext(
  context: UserCreationContext,
): "apple" | "github" | "google" | "otp" | null {
  if (context?.path === "/sign-in/email-otp") return "otp";
  // Native Sign in with Apple from the iOS app (apple-native-sign-in.ts).
  if (context?.path === "/ios/apple") return "apple";
  const provider = context?.params?.id;
  if (provider === "github" || provider === "google") return provider;
  const callbackProvider = context?.path?.match(/^\/callback\/(github|google)$/)?.[1];
  return callbackProvider === "github" || callbackProvider === "google" ? callbackProvider : null;
}

export async function handleCreatedUser(
  user: { id: string },
  context: UserCreationContext,
): Promise<void> {
  const { channel, firstTouch } = await onUserCreated(user.id, context);
  await classifyCreatedAccount(user.id);
  await wakeCloudWelcomeSequenceWorker();
  const method = signupMethodFromContext(context);
  if (!method) return;
  const consent = await readConsentFromCookies();
  const touch =
    firstTouch && consent.status === "decided" && consent.analytics
      ? {
          source: firstTouch.source,
          medium: firstTouch.medium,
          campaign: firstTouch.campaign,
        }
      : {};
  await trackServerEvent("user_signed_up", {
    consent,
    userId: user.id,
    properties: { method, channel, ...touch },
  });
}
