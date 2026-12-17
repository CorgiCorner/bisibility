import "server-only";

import { parseLocale } from "@/i18n/config";
import { postSignedBody, sendSlackMessage } from "@/lib/alerts/delivery";
import { deliverPreparedEmail } from "@/lib/alerts/prepared-email-delivery";
import { prismaPreparedEmailStore } from "@/lib/alerts/prepared-email-store";
import { DATE_FORMAT_PREFERENCES, type DateFormatPreference } from "@/lib/dates/format";
import { resolveDateFormat } from "@/lib/dates/resolve";
import { prisma } from "@/lib/db/prisma";
import { reserveEmailDailyBudget } from "@/lib/email/budget";
import { alertsEmailFrom } from "@/lib/email/from";
import { describeEmailTransport } from "@/lib/email/idempotency";
import { refreshInstanceMailRuntime } from "@/lib/email/instance-mail-store";
import { skipEmailNotification } from "@/lib/email/notification-policy";
import {
  notificationUnsubscribeConfirmUrl,
  notificationUnsubscribeUrl,
} from "@/lib/email/notification-unsubscribe";
import { assertMailNotSuppressed } from "@/lib/email/provider-feedback-store";
import { resolveEmailProvider } from "@/lib/email/registry";
import { sendEmail } from "@/lib/email/send";
import { resolveListUnsubscribeHeaders } from "@/lib/email/unsubscribe-headers";
import { upsertNotification } from "@/lib/notifications/upsert";
import { resolveCanonicalOrigin } from "@/lib/seo/origin";
import { renderSiteAuditEmail } from "./email-template";
import { auditIssueOverviewFromPages, siteAuditIssueOverview } from "./issue-overview";
import {
  deliverSiteAuditPauseEmail,
  loadSiteAuditRecipients,
  resolveSiteAuditEmailContext,
} from "./notify-recipients";
import { SITE_AUDIT_RECHECK_KIND } from "./recheck-contract";
import { siteAuditResultSchema } from "./schema";

export { deliverSiteAuditPauseEmail };

export async function notifySiteAuditCompletion(runId: string) {
  const run = await prisma.siteAuditRun.findUnique({
    where: { id: runId },
    include: {
      project: {
        select: {
          id: true,
          publicId: true,
          name: true,
          domain: true,
          ownerId: true,
          domainVerifiedAt: true,
          isSample: true,
          writeMode: true,
        },
      },
      report: { select: { publicId: true, kind: true, body: true } },
    },
  });
  if (
    !run ||
    run.report.kind === SITE_AUDIT_RECHECK_KIND ||
    run.pagesCrawled === 0 ||
    run.state === "cancelled" ||
    run.project.isSample ||
    run.project.writeMode !== "active"
  ) {
    return;
  }

  const parsedBody = siteAuditResultSchema.safeParse(run.report.body);
  if (!parsedBody.success) return;
  const parsedOverview = siteAuditIssueOverview.safeParse(
    (run.report.body as { issueOverview?: unknown })?.issueOverview,
  );
  const overview = parsedOverview.success
    ? parsedOverview.data
    : auditIssueOverviewFromPages(parsedBody.data.pages);
  const { pages, errors, warnings, notices = 0, healthScore = 0 } = parsedBody.data.summary;
  const diff = overview.diff;
  const domain = run.project.domain?.trim() || new URL(run.target).hostname;
  const origin = resolveCanonicalOrigin();
  const [recipients, context] = await Promise.all([
    loadSiteAuditRecipients(run.projectId, run.project.ownerId),
    resolveSiteAuditEmailContext(
      run.projectId,
      run.project.ownerId,
      run.project.domainVerifiedAt,
      pages,
    ),
  ]);
  const emailDisabled = skipEmailNotification("site-audit");
  if (!emailDisabled) await refreshInstanceMailRuntime();
  const provider = !emailDisabled ? resolveEmailProvider() : null;

  for (const user of recipients) {
    const mode = user.pref?.siteAuditEmailMode ?? "every_crawl";
    const emailAllowed =
      user.emailVerified &&
      user.siteAuditEmailUnsubscribedAt === null &&
      user.pref?.siteAuditEmail !== false &&
      mode !== "off" &&
      (mode === "every_crawl" ||
        errors > 0 ||
        (diff
          ? diff.newErrors > 0 || diff.resolvedErrors > 0 || diff.healthScoreDelta !== 0
          : false));

    if (!emailDisabled && emailAllowed) {
      try {
        const unsubProject = notificationUnsubscribeUrl(
          { userId: user.id, projectId: run.projectId, stream: "site_audit" },
          origin,
        );
        const unsubAll = notificationUnsubscribeUrl(
          { userId: user.id, projectId: run.projectId, stream: "site_audit_all" },
          origin,
        );
        const datePreference = (DATE_FORMAT_PREFERENCES as readonly string[]).includes(
          user.dateFormat,
        )
          ? (user.dateFormat as DateFormatPreference)
          : "auto";
        const rendered = await renderSiteAuditEmail({
          locale: parseLocale(user.uiLocale) ?? "en",
          dateFormat: resolveDateFormat(datePreference, user.uiLocale),
          origin,
          projectPublicId: run.project.publicId,
          projectName: run.project.name,
          domain,
          reportPublicId: run.report.publicId,
          completedAt: new Date(parsedBody.data.completedAt),
          pagesCrawled: pages,
          healthScore,
          errors,
          warnings,
          notices,
          overview,
          context,
          unsubscribeProjectConfirmUrl: notificationUnsubscribeConfirmUrl(unsubProject),
          unsubscribeAllConfirmUrl: notificationUnsubscribeConfirmUrl(unsubAll),
        });
        await deliverPreparedEmail({
          checkSuppression: assertMailNotSuppressed,
          identity: `site-audit:${run.publicId}:${user.id}`,
          record: async () => undefined,
          releaseUnconsumedBudgetClaim: (id) =>
            prismaPreparedEmailStore.releaseUnconsumedBudgetClaim(id),
          render: () => ({
            from: alertsEmailFrom(),
            headers: resolveListUnsubscribeHeaders(unsubProject, "bulk") ?? {},
            html: rendered.html,
            listUnsubscribeUrl: unsubProject,
            subject: rendered.subject,
            text: rendered.text,
            to: user.email,
          }),
          reserveBudget: () => reserveEmailDailyBudget("bulk"),
          send: async (message, claimProviderSend) => {
            await sendEmail({
              purpose: "site-audit",
              category: "bulk",
              claimProviderSend,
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
          },
          store: prismaPreparedEmailStore,
          transport: describeEmailTransport(provider?.id ?? null),
        });
      } catch {
        /* Never block remaining recipients or in-app delivery on per-recipient email errors. */
      }
    }

    try {
      await upsertNotification({
        userId: user.id,
        projectId: run.projectId,
        type: "site_audit_complete",
        title: `Site Audit: ${domain}`,
        body: `Health Score ${healthScore} (${errors} errors, ${warnings} warnings)`,
        idempotencyKey: `site-audit-complete:${run.publicId}:${user.id}`,
        version: 1,
        payload: {
          href: `/app/${run.project.publicId}/site-audit?audit=${run.report.publicId}`,
          healthScore,
          healthScoreDelta: diff?.healthScoreDelta ?? null,
          errors,
          warnings,
          pages,
        },
      });
    } catch {
      /* In-app bell failure stays isolated. */
    }
  }

  if (diff && (diff.newErrors > 0 || diff.healthScoreDelta <= -10)) {
    const [slack, webhooks] = await Promise.all([
      prisma.slackConnection.findUnique({
        where: { projectId: run.projectId },
        select: { id: true, enabled: true },
      }),
      prisma.webhookEndpoint.findMany({
        where: { projectId: run.projectId, enabled: true },
        select: { id: true, publicId: true, url: true, hmacSecret: true },
      }),
    ]);
    const auditUrl = `${origin.replace(/\/+$/, "")}/app/${run.project.publicId}/site-audit?audit=${encodeURIComponent(run.report.publicId)}`;
    if (slack?.enabled) {
      await sendSlackMessage(
        slack,
        `Site Audit alert for ${domain}: Health Score ${healthScore} (${diff.healthScoreDelta >= 0 ? "+" : ""}${diff.healthScoreDelta}), +${diff.newErrors} new errors. ${auditUrl}`,
      ).catch(() => undefined);
    }
    for (const endpoint of webhooks) {
      await postSignedBody(endpoint, {
        event: "site_audit.regression",
        project_id: run.project.publicId,
        domain,
        report_id: run.report.publicId,
        health_score: healthScore,
        health_score_delta: diff.healthScoreDelta,
        new_errors: diff.newErrors,
        url: auditUrl,
      }).catch(() => undefined);
    }
  }
}
