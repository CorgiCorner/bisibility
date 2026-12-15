"use client";

import { AppDrawer } from "@/components/ui/AppDrawer";
import { PillBadge } from "@/components/ui/Pill";
import { hasAuditContent } from "@/lib/site-audit/presentation";
import type { SiteAuditIssue, SiteAuditPage } from "@/lib/site-audit/schema";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { siteAuditOpenInPagesHref } from "./SiteAuditAffectedPagesDrawer";

export function SiteAuditPageDetailsDrawer({
  domain,
  issueMessage,
  onClose,
  onExited,
  open,
  projectId,
  selectedPage,
}: Readonly<{
  domain?: string;
  issueMessage: (issue: SiteAuditIssue) => string;
  onClose: () => void;
  onExited: () => void;
  open: boolean;
  projectId?: string;
  selectedPage: SiteAuditPage | null;
}>) {
  const t = useTranslations("projectSiteAudit");
  const pagesHref = selectedPage
    ? siteAuditOpenInPagesHref(projectId, domain, selectedPage.finalUrl || selectedPage.url)
    : null;

  return (
    <AppDrawer
      open={open}
      onClose={onClose}
      onExited={onExited}
      title={t("details")}
      description={selectedPage?.url}
      sheetOnMobile
    >
      {selectedPage ? (
        <div className="grid min-w-0 gap-4 text-[13px]">
          {pagesHref ? (
            <div>
              <Link
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[12px] font-medium text-fg-muted hover:bg-bg-subtle hover:text-accent-text"
                href={pagesHref}
              >
                {t("findings.openInPages")}
                <ArrowUpRight aria-hidden size={12} weight="regular" />
              </Link>
            </div>
          ) : null}
          <dl className="m-0 grid gap-3">
            <div>
              <dt className="text-fg-muted">{t("columns.0")}</dt>
              <dd className="m-0 break-all">
                {hasAuditContent(selectedPage)
                  ? (selectedPage.title ?? t("noTitle"))
                  : t("notAssessed")}
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted">{t("descriptionLabel")}</dt>
              <dd className="m-0">
                {hasAuditContent(selectedPage)
                  ? (selectedPage.description ?? t("missing"))
                  : t("notAssessed")}
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted">{t("canonicalLabel")}</dt>
              <dd className="m-0 break-all">
                {hasAuditContent(selectedPage)
                  ? (selectedPage.canonical ?? t("missing"))
                  : t("notAssessed")}
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted">{t("robotsLabel")}</dt>
              <dd className="m-0">
                {hasAuditContent(selectedPage)
                  ? (selectedPage.robots ?? t("noDirective"))
                  : t("notAssessed")}
              </dd>
            </div>
          </dl>
          {selectedPage.headings.map((heading, index) => (
            <p className="m-0" key={`${index}:${heading.text}`}>
              H{heading.level}: {heading.text}
            </p>
          ))}
          {selectedPage.issues.length ? (
            <ul className="m-0 grid gap-2 pl-4">
              {selectedPage.issues.map((issue) => (
                <li
                  className={issue.severity === "error" ? "text-red-text" : "text-fg-muted"}
                  key={issue.code}
                >
                  {issueMessage(issue)}
                </li>
              ))}
            </ul>
          ) : (
            <PillBadge>{t("passed")}</PillBadge>
          )}
        </div>
      ) : null}
    </AppDrawer>
  );
}
