import "server-only";

import { resolveFounderEmailIdentity } from "./founder-email-identity";
import { oneClickUnsubscribeUrl } from "./one-click-link";
import { sendEmail } from "./send";
import { welcomeEmail, welcomeFollowupEmail, welcomePmfCheckinEmail } from "./welcome-template";

type WelcomeRecipient = {
  email: string;
  name: string;
  profileNameTrusted: boolean;
};

type WelcomeVariant = "completed" | "incomplete";

export type PreparedWelcomeEmail = {
  category: "transactional";
  from: string;
  html: string;
  replyTo: string;
  subject: string;
  text: string;
  to: string;
};

export function prepareWelcomeEmail(
  recipient: WelcomeRecipient & { projectRef: string | null; variant: WelcomeVariant },
  origin: string,
): PreparedWelcomeEmail {
  const identity = resolveFounderEmailIdentity();
  const message = welcomeEmail({ ...recipient, ...identity, origin });
  return { ...message, category: "transactional", to: recipient.email };
}

export async function sendPreparedWelcomeEmail(prepared: PreparedWelcomeEmail) {
  return sendEmail({ ...prepared, purpose: "welcome" });
}

async function sendBulkFounderEmail(
  recipient: WelcomeRecipient & { unsubscribeUrl: string },
  purpose: "founder-followup" | "founder-pmf-checkin",
  buildMessage: typeof welcomeFollowupEmail,
) {
  const identity = resolveFounderEmailIdentity();
  const message = buildMessage({ ...recipient, ...identity });
  return sendEmail({
    purpose,
    ...message,
    category: "bulk",
    to: recipient.email,
    listUnsubscribeUrl: oneClickUnsubscribeUrl(recipient.unsubscribeUrl, "marketing"),
  });
}

export async function sendWelcomeFollowupEmail(
  recipient: WelcomeRecipient & { unsubscribeUrl: string },
) {
  return sendBulkFounderEmail(recipient, "founder-followup", welcomeFollowupEmail);
}

export async function sendWelcomePmfCheckinEmail(
  recipient: WelcomeRecipient & { unsubscribeUrl: string },
) {
  return sendBulkFounderEmail(recipient, "founder-pmf-checkin", welcomePmfCheckinEmail);
}
