import { isTruthyFlag } from "@/lib/rank-check/dispatcher-config";

export const ACCOUNT_ACCESS_EMAIL_PURPOSES = [
  "sign-in",
  "email-verification",
  "forget-password",
  "change-email",
  "team-invitation",
] as const;
/** Owner alerts stay on when product notification email is switched off. */
const OPERATIONAL_EMAIL_PURPOSES = ["ai-limit-alert"] as const;
/** Product and lifecycle notification purposes controlled by EMAIL_NOTIFICATIONS_DISABLED. */
export const LIFECYCLE_EMAIL_PURPOSES = [
  "welcome",
  "founder-followup",
  "founder-pmf-checkin",
] as const;
/** Extensions define their own notification purposes; account-access and operational purposes bypass the switch. */
export type EmailPurpose = string;

export const NOTIFICATIONS_DISABLED_REASON =
  "Notification email is disabled; sign-in and other account-access email remain enabled.";

export function emailNotificationsDisabled() {
  return isTruthyFlag(process.env.EMAIL_NOTIFICATIONS_DISABLED);
}

/** Unknown and omitted purposes fail closed when notification delivery is disabled. */
export function skipEmailNotification(purpose: EmailPurpose = "notification") {
  if (
    !emailNotificationsDisabled() ||
    (ACCOUNT_ACCESS_EMAIL_PURPOSES as readonly string[]).includes(purpose) ||
    (OPERATIONAL_EMAIL_PURPOSES as readonly string[]).includes(purpose)
  )
    return false;
  console.info(`[email] skipped purpose=${purpose}: notifications disabled`);
  return true;
}
