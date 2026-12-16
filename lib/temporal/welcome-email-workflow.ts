import { patched, proxyActivities, sleep } from "@temporalio/workflow";
import type {
  sendWelcomeFollowupActivity as sendFollowupActivity,
  sendWelcomePmfCheckinActivity as sendPmfCheckinActivity,
  sendWelcomeEmailActivity as sendWelcomeActivity,
} from "./welcome-email-activity";

const { sendWelcomeEmailActivity, sendWelcomeFollowupActivity, sendWelcomePmfCheckinActivity } =
  proxyActivities<{
    sendWelcomeEmailActivity: typeof sendWelcomeActivity;
    sendWelcomeFollowupActivity: typeof sendFollowupActivity;
    sendWelcomePmfCheckinActivity: typeof sendPmfCheckinActivity;
  }>({
    retry: {
      backoffCoefficient: 2,
      initialInterval: "10 seconds",
      maximumAttempts: 24,
      maximumInterval: "10 minutes",
    },
    startToCloseTimeout: "1 minute",
  });

export async function welcomeFollowupWorkflow(input: { userId: string }) {
  await sleep("1 hour");
  let welcomeResult: { status: string } | undefined;
  try {
    welcomeResult = await sendWelcomeEmailActivity(input);
  } catch {
    // Welcome email exhausted its activity retries; the follow-up is independent.
  }
  if (welcomeResult?.status === "invited_member") {
    return welcomeResult;
  }
  await sleep("47 hours");
  const followupResult = await sendWelcomeFollowupActivity(input);
  if (patched("welcome-pmf-checkin-v1")) {
    if (followupResult.status === "invited_member") {
      return followupResult;
    }
    await sleep("96 hours");
    return sendWelcomePmfCheckinActivity(input);
  }
  return followupResult;
}
