import "server-only";
import { prisma } from "@/lib/db/prisma";
import { reserveEmailDailyBudget } from "@/lib/email/budget";
import { alertsEmailFrom } from "@/lib/email/from";
import { describeEmailTransport } from "@/lib/email/idempotency";
import { refreshInstanceMailRuntime } from "@/lib/email/instance-mail-store";
import {
  NOTIFICATIONS_DISABLED_REASON,
  skipEmailNotification,
} from "@/lib/email/notification-policy";
import {
  notificationUnsubscribeFooter,
  notificationUnsubscribeUrl,
} from "@/lib/email/notification-unsubscribe";
import { assertMailNotSuppressed } from "@/lib/email/provider-feedback-store";
import { resolveEmailProvider } from "@/lib/email/registry";
import { sendEmail } from "@/lib/email/send";
import { EmailSuppressedError } from "@/lib/email/types";
import { resolveListUnsubscribeHeaders } from "@/lib/email/unsubscribe-headers";
import { resolveCanonicalOrigin } from "@/lib/seo/origin";
import { classifyDeliveryFailure, deliveryFailureMessage } from "@/lib/temporal/delivery-failures";
import { localizedAiSearchDeliveryCopy } from "./ai-search-delivery-copy";
import { legacyDigestAdmission } from "./digest-legacy-admission";
import { renderAlertDigest } from "./digest-render";
import type { AlertDigestJob } from "./digest-types";
import {
  deliverPreparedEmail,
  digestEmailCanonicalEncoding,
  digestEmailIdentity,
  EmailAttemptLogError,
  RecordedDeliveryError,
} from "./prepared-email-delivery";
import { prismaPreparedEmailStore } from "./prepared-email-store";
import type { AlertEmailRecipient } from "./recipients";
import {
  AlertDeliverySkipped,
  alertEmailSendGate,
  digestRefusal,
  requireAlertEmailSend,
} from "./send-gate";

async function digestEmailForRecipient(job: AlertDigestJob, userId: string) {
  const first = job.alerts?.[0];
  // Jobs queued before alert payloads were stored keep their prerendered email.
  if (!first) return job.email;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { uiLocale: true } });
  const copy = await localizedAiSearchDeliveryCopy(user?.uiLocale ?? undefined);
  return renderAlertDigest(
    {
      ...job,
      createdAt: new Date(job.createdAt),
      projectId: first.projectId,
      ruleId: first.ruleId,
    },
    copy,
  ).email;
}

export async function deliverAlertDigestEmailActivity(input: {
  job: AlertDigestJob;
  recipient: AlertEmailRecipient;
}) {
  try {
    if (skipEmailNotification("alert-digest"))
      return { delivered: false, skipped: true, reason: NOTIFICATIONS_DISABLED_REASON };
    const identityInput = {
      alertIds: input.job.alertIds,
      ruleId: input.job.ruleId,
      userId: input.recipient.userId,
    };
    const identity = digestEmailIdentity(identityInput);
    const identityInputs = digestEmailCanonicalEncoding(identityInput);
    const existing = await prismaPreparedEmailStore.find(identity);
    const admission = await legacyDigestAdmission(input.job);
    if (admission) {
      return existing?.state === "accepted"
        ? { delivered: true, skipped: false }
        : { ...admission, skipped: false };
    }

    const gate = await alertEmailSendGate({
      alertIds: input.job.alertIds,
      projectId: input.job.projectId,
      ruleId: input.job.ruleId,
      userId: input.recipient.userId,
    });
    if (!gate.allowed) return digestRefusal(gate.reason);
    const latest =
      existing && existing.state !== "prepared"
        ? null
        : await requireAlertEmailSend({
            alertIds: input.job.alertIds,
            projectId: input.job.projectId,
            ruleId: input.job.ruleId,
            userId: input.recipient.userId,
          });
    const email = existing
      ? input.job.email
      : await digestEmailForRecipient(input.job, gate.userId);
    await refreshInstanceMailRuntime();
    const provider = resolveEmailProvider();
    return await deliverPreparedEmail({
      checkSuppression: assertMailNotSuppressed,
      identity,
      identityInputs,
      record: async () => undefined,
      releaseUnconsumedBudgetClaim: (id) =>
        prismaPreparedEmailStore.releaseUnconsumedBudgetClaim(id),
      render: () => {
        const url = notificationUnsubscribeUrl(
          { projectId: input.job.projectId, stream: "alert", userId: input.recipient.userId },
          resolveCanonicalOrigin(),
        );
        const content = notificationUnsubscribeFooter(email, url);
        return {
          from: alertsEmailFrom(),
          headers: resolveListUnsubscribeHeaders(url, "bulk") ?? {},
          html: content.html,
          listUnsubscribeUrl: url,
          subject: email.subject,
          text: content.text,
          to: latest?.email ?? gate.email,
        };
      },
      reserveBudget: () => reserveEmailDailyBudget("bulk"),
      send: async (message, claimProviderSend) => {
        const submitted = await sendEmail({
          purpose: "alert-digest",
          beforeProviderSend: () =>
            requireAlertEmailSend({
              alertIds: input.job.alertIds,
              projectId: input.job.projectId,
              ruleId: input.job.ruleId,
              userId: input.recipient.userId,
            }).then(() => undefined),
          claimProviderSend,
          category: "bulk",
          dailyBudgetReserved: message.dailyBudgetReserved,
          from: message.from,
          headers: message.headers,
          html: message.html,
          idempotencyKey: message.idempotencyKey,
          listUnsubscribeUrl: message.listUnsubscribeUrl,
          subject: message.subject,
          text: message.text,
          to: message.to,
        });
        if (submitted === false) throw new AlertDeliverySkipped(NOTIFICATIONS_DISABLED_REASON);
      },
      store: prismaPreparedEmailStore,
      transport: describeEmailTransport(provider?.id ?? null),
    });
  } catch (error) {
    if (error instanceof AlertDeliverySkipped) return digestRefusal(error.message);
    if (error instanceof EmailSuppressedError) return digestRefusal(error.message);
    if (error instanceof EmailAttemptLogError) throw error;
    if (error instanceof RecordedDeliveryError) {
      throw classifyDeliveryFailure(error.cause, "email", deliveryFailureMessage(error.cause));
    }
    const errorMessage = deliveryFailureMessage(error, "Alert digest delivery failed.");
    throw classifyDeliveryFailure(error, "email", errorMessage);
  }
}
