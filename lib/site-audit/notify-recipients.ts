import "server-only";

import { parseLocale } from "@/i18n/config";
import { prisma } from "@/lib/db/prisma";
import { isProjectDomainVerified } from "@/lib/domain-verification/status";
import { alertsEmailFrom } from "@/lib/email/from";
import { skipEmailNotification } from "@/lib/email/notification-policy";
import {
  notificationUnsubscribeConfirmUrl,
  notificationUnsubscribeUrl,
} from "@/lib/email/notification-unsubscribe";
import { sendEmail } from "@/lib/email/send";
import { resolveOwnersPaidCoverage } from "@/lib/operations/access-extension";
import { resolveCanonicalOrigin } from "@/lib/seo/origin";
import { readSiteAuditAllowance } from "./budget-extension";
import { renderSiteAuditPauseEmail, type SiteAuditEmailContext } from "./email-template";

export type SiteAuditRecipientPrefs = {
  id: string;
  email: string;
  emailVerified: boolean;
  uiLocale: string;
  dateFormat: string;
  deactivatedAt: Date | null;
  siteAuditEmailUnsubscribedAt: Date | null;
  pref: {
    siteAuditEmail: boolean;
    siteAuditEmailMode: "every_crawl" | "changes_or_errors" | "off";
    siteAuditInApp: boolean;
  } | null;
};

const recipientUserSelect = {
  id: true,
  email: true,
  emailVerified: true,
  uiLocale: true,
  dateFormat: true,
  deactivatedAt: true,
  siteAuditEmailUnsubscribedAt: true,
} as const;

export async function loadSiteAuditRecipients(
  projectId: string,
  ownerId: string,
): Promise<SiteAuditRecipientPrefs[]> {
  const [owner, members, prefs] = await Promise.all([
    prisma.user.findUnique({ where: { id: ownerId }, select: recipientUserSelect }),
    prisma.membership.findMany({
      where: { projectId },
      select: { user: { select: recipientUserSelect } },
    }),
    prisma.notificationPreference.findMany({
      where: { projectId },
      select: {
        userId: true,
        siteAuditEmail: true,
        siteAuditEmailMode: true,
        siteAuditInApp: true,
      },
    }),
  ]);
  const prefMap = new Map(prefs.map((p) => [p.userId, p]));
  const users = new Map<string, Omit<SiteAuditRecipientPrefs, "pref">>();
  if (owner) users.set(owner.id, owner);
  for (const m of members) users.set(m.user.id, m.user);
  return [...users.values()]
    .filter((u) => u.deactivatedAt === null)
    .map((u) => ({ ...u, pref: prefMap.get(u.id) ?? null }));
}

export async function resolveSiteAuditEmailContext(
  projectId: string,
  ownerId: string,
  domain: string,
  pagesCrawled: number,
): Promise<SiteAuditEmailContext> {
  const paidOwners = await resolveOwnersPaidCoverage([ownerId]);
  if (paidOwners.has(ownerId)) return { kind: "paid" };
  const allowance = await readSiteAuditAllowance(projectId).catch(() => null);
  if (
    allowance?.verification === "unverified" &&
    !(await isProjectDomainVerified(projectId, domain))
  ) {
    return { kind: "unverified", limit: allowance.verifiedMaxPages || 250 };
  }
  const cap = allowance?.perAudit ?? 250;
  if (pagesCrawled >= cap) return { kind: "free_cap", limit: cap };
  return { kind: "paid" };
}

export async function deliverSiteAuditPauseEmail(input: {
  ownerId: string;
  projectId: string;
  projectPublicId: string;
  projectName: string;
  domain: string;
}) {
  if (skipEmailNotification("site-audit")) return;
  const user = await prisma.user.findUnique({
    where: { id: input.ownerId },
    select: {
      email: true,
      emailVerified: true,
      uiLocale: true,
      siteAuditEmailUnsubscribedAt: true,
    },
  });
  if (!user?.emailVerified || user.siteAuditEmailUnsubscribedAt) return;
  const origin = resolveCanonicalOrigin();
  const unsubProject = notificationUnsubscribeUrl(
    { userId: input.ownerId, projectId: input.projectId, stream: "site_audit" },
    origin,
  );
  const unsubAll = notificationUnsubscribeUrl(
    { userId: input.ownerId, projectId: input.projectId, stream: "site_audit_all" },
    origin,
  );
  const rendered = await renderSiteAuditPauseEmail({
    locale: parseLocale(user.uiLocale) ?? "en",
    origin,
    projectPublicId: input.projectPublicId,
    domain: input.domain,
    unsubscribeProjectConfirmUrl: notificationUnsubscribeConfirmUrl(unsubProject),
    unsubscribeAllConfirmUrl: notificationUnsubscribeConfirmUrl(unsubAll),
  });
  await sendEmail({
    purpose: "site-audit",
    category: "bulk",
    from: alertsEmailFrom(),
    to: user.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    listUnsubscribeUrl: unsubProject,
  }).catch(() => undefined);
}
