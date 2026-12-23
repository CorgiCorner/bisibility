import "server-only";
import { prisma } from "@/lib/db/prisma";
import { resolveFounderEmailIdentity } from "@/lib/email/founder-email-identity";
import { createMarketingUnsubscribeToken } from "@/lib/email/marketing-unsubscribe";
import { EmailSendError, EmailSuppressedError } from "@/lib/email/types";
import {
  prepareWelcomeEmail,
  sendPreparedWelcomeEmail,
  sendWelcomeFollowupEmail,
  sendWelcomePmfCheckinEmail,
} from "@/lib/email/welcome-delivery";
import { NotificationType } from "@/lib/generated/prisma/client";
import { createNotification } from "@/lib/notifications/create";
import { absoluteUrl, resolveCanonicalOrigin } from "@/lib/seo/origin";
import { skipEmailNotification } from "../email/notification-policy";

const OAUTH_PROVIDERS = new Set(["github", "google"]);

export async function sendWelcomeEmailActivity({ userId }: { userId: string }) {
  if (skipEmailNotification("welcome")) return { status: "notifications_disabled" as const };
  const user = await prisma.user.findUnique({
    select: {
      accounts: { select: { providerId: true } },
      deactivatedAt: true,
      email: true,
      name: true,
      _count: { select: { memberships: true, projects: true } },
      // One row decides both the email variant and its project links, so the "completed"
      // copy can never point at a different project than the one it describes. Only
      // non-sample projects count, and "completed" requires at least one completed check.
      projects: {
        orderBy: [{ createdAt: "asc" }],
        select: {
          keywords: {
            select: { id: true },
            take: 1,
            where: { rankChecks: { some: { status: "completed" } } },
          },
          publicId: true,
        },
        where: { isSample: false },
      },
    },
    where: { id: userId },
  });

  if (!user) return { status: "missing" as const };
  if (user.deactivatedAt) return { status: "deactivated" as const };
  if (user._count.memberships > 0 && user._count.projects === 0) {
    return { status: "invited_member" as const };
  }

  const origin = resolveCanonicalOrigin();
  const completedProject = user.projects.find((project) => project.keywords.length > 0) ?? null;
  const targetProject = completedProject ?? user.projects[0] ?? null;
  const variant = completedProject ? "completed" : "incomplete";
  const prepared = prepareWelcomeEmail(
    {
      email: user.email,
      name: user.name,
      profileNameTrusted: user.accounts.some(({ providerId }) => OAUTH_PROVIDERS.has(providerId)),
      projectRef: targetProject?.publicId ?? null,
      variant,
    },
    origin,
  );

  const body =
    variant === "completed"
      ? "Your first check is a baseline. Let it run for a week or two while history builds."
      : "Setup did not get all the way through, but nothing is lost. Pick it up in bisibility Cloud.";

  const claim = await createNotification(
    userId,
    null,
    NotificationType.system,
    "Welcome to bisibility Cloud",
    body,
    { variant },
    "welcome_email",
  );

  if (!claim) return { status: "already_sent" as const };

  try {
    if ((await sendPreparedWelcomeEmail(prepared)) === false) {
      await prisma.notification.delete({ where: { id: claim.id } });
      return { status: "notifications_disabled" as const };
    }
  } catch (error) {
    if (error instanceof EmailSendError && error.ambiguous) return { status: "unknown" as const };
    try {
      await prisma.notification.delete({ where: { id: claim.id } });
    } catch {
      console.error("welcome email: failed to release delivery claim");
    }
    throw error;
  }

  return { status: "sent" as const };
}

async function sendFounderBulkEmailActivity(
  userId: string,
  config: {
    body: string;
    buildTitle: (founderName: string) => string;
    deliver: typeof sendWelcomeFollowupEmail;
    idempotencyKey: string;
    logLabel: string;
    purpose: "founder-followup" | "founder-pmf-checkin";
  },
) {
  if (skipEmailNotification(config.purpose)) return { status: "notifications_disabled" as const };
  const user = await prisma.user.findUnique({
    select: {
      accounts: { select: { providerId: true } },
      deactivatedAt: true,
      email: true,
      name: true,
      marketingEmailUnsubscribedAt: true,
      _count: { select: { memberships: true, projects: true } },
    },
    where: { id: userId },
  });

  if (!user) return { status: "missing" as const };
  if (user.deactivatedAt) return { status: "deactivated" as const };
  if (user._count.memberships > 0 && user._count.projects === 0) {
    return { status: "invited_member" as const };
  }
  if (user.marketingEmailUnsubscribedAt) return { status: "unsubscribed" as const };

  const token = createMarketingUnsubscribeToken(userId);
  const origin = resolveCanonicalOrigin();
  const unsubscribeUrl = absoluteUrl(
    origin,
    `/email/unsubscribe?token=${encodeURIComponent(token)}`,
  );
  const identity = resolveFounderEmailIdentity();
  const founderName = identity.founderName ?? "the bisibility team";

  const claim = await createNotification(
    userId,
    null,
    NotificationType.system,
    config.buildTitle(founderName),
    config.body,
    undefined,
    config.idempotencyKey,
  );

  if (!claim) return { status: "already_sent" as const };

  try {
    const submitted = await config.deliver({
      email: user.email,
      name: user.name,
      profileNameTrusted: user.accounts.some(({ providerId }) => OAUTH_PROVIDERS.has(providerId)),
      unsubscribeUrl,
    });
    if (submitted === false) {
      await prisma.notification.delete({ where: { id: claim.id } });
      return { status: "notifications_disabled" as const };
    }
  } catch (error) {
    if (error instanceof EmailSendError && error.ambiguous) return { status: "unknown" as const };
    if (error instanceof EmailSuppressedError) return { status: "suppressed" as const };
    try {
      await prisma.notification.delete({ where: { id: claim.id } });
    } catch {
      console.error(`${config.logLabel}: failed to release delivery claim`);
    }
    throw error;
  }

  return { status: "sent" as const };
}

export async function sendWelcomeFollowupActivity({ userId }: { userId: string }) {
  return sendFounderBulkEmailActivity(userId, {
    body: "Quick question: what made you sign up, and what were you using before?",
    buildTitle: (founderName) => `A note from ${founderName}`,
    deliver: sendWelcomeFollowupEmail,
    idempotencyKey: "founder_checkin_email",
    logLabel: "welcome follow-up",
    purpose: "founder-followup",
  });
}

export async function sendWelcomePmfCheckinActivity({ userId }: { userId: string }) {
  return sendFounderBulkEmailActivity(userId, {
    body: "How would you feel if you could no longer use bisibility?",
    buildTitle: (founderName) => `Feedback check-in from ${founderName}`,
    deliver: sendWelcomePmfCheckinEmail,
    idempotencyKey: "founder_pmf_checkin_email",
    logLabel: "welcome pmf check-in",
    purpose: "founder-pmf-checkin",
  });
}
