"use client";

import { OverviewColumns, SearchConsolePanel } from "@/components/projects/ProjectOverviewPanels";
import { WorkspaceTile } from "@/components/shell/WorkspaceTile";
import { Button } from "@/components/ui/Button";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { appPath } from "@/lib/routing/app-path";
import { CheckCircleIcon as CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { GearSixIcon as GearSix } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

type PulseTab = "overview" | "search_console";

export function ProjectDashboardPulse({
  isCloud,
  project,
}: Readonly<{
  isCloud: boolean;
  project: ProjectOverviewItem;
}>) {
  const t = useTranslations("shell.projectsOverview");
  const [tab, setTab] = useState<PulseTab>("overview");
  const verifyHref = `${appPath(project.publicId, "settings/general")}?return_to=${encodeURIComponent(appPath(project.publicId, "dashboard"))}#domain-verification`;
  const settingsHref = appPath(project.publicId, "settings/general");

  return (
    <section
      aria-label={t("tabs.overview")}
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      data-testid="project-dashboard-pulse"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <WorkspaceTile domain={project.domain} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-semibold text-fg">{project.name}</span>
              {project.frozen ? (
                <span className="inline-flex items-center rounded-full border border-border bg-bg-inset px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                  {t("status.frozen")}
                </span>
              ) : project.domainVerified ? (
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

        <div className="flex flex-wrap items-center gap-2">
          {!project.frozen ? (
            <div
              aria-label={t("title")}
              className="inline-flex rounded-control border border-border bg-bg-subtle p-0.5"
              role="tablist"
            >
              {(
                [
                  { id: "overview" as const, label: t("tabs.overview") },
                  { id: "search_console" as const, label: t("tabs.searchConsole") },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    aria-selected={active}
                    className={`cursor-pointer rounded-[5px] border-0 px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "bg-bg-elev text-fg shadow-xs"
                        : "bg-transparent text-fg-muted hover:text-fg"
                    }`}
                    onClick={() => setTab(item.id)}
                    role="tab"
                    type="button"
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          {isCloud && !project.domainVerified ? (
            <Button href={verifyHref} size="xs" variant="secondary">
              {t("actions.verifyDomain")}
            </Button>
          ) : (
            <Link
              aria-label={t("actions.settings")}
              className="inline-flex size-7 items-center justify-center rounded-control border border-border bg-bg-elev text-fg-muted transition-colors hover:border-border-control-hover hover:text-fg"
              href={settingsHref}
              title={t("actions.settings")}
            >
              <GearSix aria-hidden size={14} weight="regular" />
            </Link>
          )}
        </div>
      </header>

      {project.frozen ? (
        <div className="flex flex-col items-center justify-center gap-2.5 bg-bg-subtle/40 px-4 py-6 text-center">
          <p className="m-0 max-w-md text-xs text-fg-muted">
            {t.rich("frozenPrompt", {
              verify: (chunks) => (
                <Link
                  className="font-medium text-accent-text underline-offset-2 hover:underline"
                  href={verifyHref}
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
      ) : tab === "search_console" ? (
        <SearchConsolePanel project={project} />
      ) : (
        <OverviewColumns project={project} />
      )}
    </section>
  );
}
