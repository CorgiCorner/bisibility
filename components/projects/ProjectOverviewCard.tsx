"use client";

import {
  OverviewColumns,
  RankTrackerPanel,
  SearchConsolePanel,
} from "@/components/projects/ProjectOverviewPanels";
import type { QuickCheckKind } from "@/components/projects/ProjectQuickCheckModal";
import { WorkspaceTile } from "@/components/shell/WorkspaceTile";
import { Button } from "@/components/ui/Button";
import { type RowActionItem, RowActionsMenu } from "@/components/ui/RowActionsMenu";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { appPath } from "@/lib/routing/app-path";
import { CheckCircleIcon as CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

export type ProjectsOverviewTab = "overview" | "rank_tracker" | "search_console";

export function ProjectOverviewCard({
  isCloud,
  onConfigureSchedule,
  onRunCheck,
  onVerifyOwnership,
  project,
  tab,
}: Readonly<{
  isCloud: boolean;
  onConfigureSchedule?: (project: ProjectOverviewItem) => void;
  onRunCheck?: (project: ProjectOverviewItem, kind: QuickCheckKind) => void;
  onVerifyOwnership?: (project: ProjectOverviewItem) => void;
  project: ProjectOverviewItem;
  tab: ProjectsOverviewTab;
}>) {
  const router = useRouter();
  const t = useTranslations("shell.projectsOverview");
  const qt = useTranslations("shell.projectsOverview.quickCheck");
  const verifyHref = `${appPath(project.publicId, "settings/general")}?return_to=${encodeURIComponent("/app/projects")}#domain-verification`;
  const openHref =
    tab === "rank_tracker"
      ? appPath(project.publicId, "rank-tracker")
      : tab === "search_console"
        ? appPath(project.publicId, "search-console")
        : appPath(project.publicId, "dashboard");
  const menuItems: RowActionItem[] = [
    ...(!project.frozen
      ? [
          {
            label: qt("rankCheckTitle"),
            onSelect: () =>
              onRunCheck
                ? onRunCheck(project, "rank_check")
                : router.push(appPath(project.publicId, "rank-tracker")),
          },
          {
            label: qt("siteAuditTitle"),
            onSelect: () =>
              onRunCheck
                ? onRunCheck(project, "site_audit")
                : router.push(appPath(project.publicId, "site-audit")),
          },
          {
            label: qt("domainOverviewTitle"),
            onSelect: () =>
              onRunCheck
                ? onRunCheck(project, "domain_overview")
                : router.push(appPath(project.publicId, "domain-overview")),
          },
          {
            label: qt("backlinksTitle"),
            onSelect: () =>
              onRunCheck
                ? onRunCheck(project, "backlinks")
                : router.push(appPath(project.publicId, "backlinks")),
          },
        ]
      : []),
    ...(isCloud && !project.domainVerified && onVerifyOwnership
      ? [{ label: t("actions.verifyDomain"), onSelect: () => onVerifyOwnership(project) }]
      : []),
    ...(!project.frozen && onConfigureSchedule
      ? [{ label: t("actions.refreshSchedule"), onSelect: () => onConfigureSchedule(project) }]
      : []),
    {
      label: t("actions.settings"),
      onSelect: () => router.push(appPath(project.publicId, "settings/general")),
    },
  ];

  return (
    <article
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      data-testid={`project-card-${project.publicId}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <WorkspaceTile domain={project.domain} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                className="truncate text-sm font-semibold text-fg hover:text-accent-text"
                href={appPath(project.publicId, "dashboard")}
              >
                {project.name}
              </Link>
              {project.frozen ? null : project.domainVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-green-text/25 bg-green-text/10 px-2 py-0.5 text-[11px] font-medium text-green-text">
                  <CheckCircle aria-hidden size={12} weight="regular" />
                  {t("status.verified")}
                </span>
              ) : isCloud ? (
                <span className="inline-flex items-center rounded-full border border-border bg-bg-inset px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                  {t("status.unverified")}
                </span>
              ) : null}
            </div>
            {project.domain ? (
              <p className="m-0 truncate text-xs text-fg-muted">{project.domain}</p>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {project.frozen ? null : (
            <Button href={openHref} size="xs" variant="secondary">
              {t("actions.open")}
            </Button>
          )}
          <RowActionsMenu ariaLabel={t("actions.menu")} items={menuItems} size="xs" />
        </div>
      </header>

      {tab === "overview" && project.frozen ? (
        <div
          className="flex flex-col items-center justify-center gap-2 bg-bg-subtle/40 px-4 py-7 text-center"
          data-testid={`project-frozen-${project.publicId}`}
        >
          <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-text">
            {t("status.frozen")}
          </span>
          <p className="m-0 max-w-md text-xs text-fg-muted">
            {t.rich("frozenPrompt", {
              verify: (chunks) =>
                onVerifyOwnership ? (
                  <button
                    className="cursor-pointer border-0 bg-transparent p-0 font-medium text-accent-text underline-offset-4 hover:underline"
                    onClick={() => onVerifyOwnership(project)}
                    type="button"
                  >
                    {chunks}
                  </button>
                ) : (
                  <Link
                    className="font-medium text-accent-text underline-offset-4 hover:underline"
                    href={verifyHref}
                  >
                    {chunks}
                  </Link>
                ),
            })}
          </p>
        </div>
      ) : tab === "rank_tracker" ? (
        <RankTrackerPanel project={project} />
      ) : tab === "search_console" ? (
        <SearchConsolePanel project={project} />
      ) : (
        <OverviewColumns project={project} />
      )}
    </article>
  );
}
