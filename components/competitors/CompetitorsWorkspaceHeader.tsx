"use client";

import { AddCompetitorAction } from "@/components/competitors/AddCompetitorAction";
import { tabCountClassName, tabTriggerClassName } from "@/components/ui/Tabs";
import type { CompetitorScope } from "@/lib/competitors/scope-model";
import type { SuggestedCompetitor } from "@/lib/competitors/types";
import {
  type CompetitorWorkspaceTab,
  competitorWorkspaceHref,
} from "@/lib/competitors/workspace-navigation";
import { appPath } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { GearSixIcon as GearSix } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

type CompetitorsWorkspaceHeaderProps = {
  activeTab: CompetitorWorkspaceTab;
  activeViewId: string | null;
  canCreate: boolean;
  discoveredCount: number;
  gapOpportunityCount: number;
  managedCount: number;
  projectDomain?: string;
  projectId: string;
  projectRef: string;
  scope: CompetitorScope | null;
  suggestions: SuggestedCompetitor[];
};

export function CompetitorsWorkspaceHeader({
  activeTab,
  activeViewId,
  canCreate,
  discoveredCount,
  gapOpportunityCount,
  managedCount,
  projectDomain,
  projectId,
  projectRef,
  scope,
  suggestions,
}: Readonly<CompetitorsWorkspaceHeaderProps>) {
  const t = useTranslations("projectCompetitors.workspace");
  const format = useFormatter();

  const tabHref = (tab: CompetitorWorkspaceTab) =>
    competitorWorkspaceHref(projectRef, {
      scope: tab === "overview" || tab === "gap" ? scope : undefined,
      tab,
      viewId: tab === "overview" || tab === "gap" ? activeViewId : undefined,
    });

  const tabs: Array<{ count?: number; id: CompetitorWorkspaceTab; label: string }> = [
    { id: "overview", label: t("tabs.overview") },
    {
      count: gapOpportunityCount > 0 ? gapOpportunityCount : undefined,
      id: "gap",
      label: t("tabs.gap"),
    },
    {
      count: discoveredCount > 0 ? discoveredCount : undefined,
      id: "discover",
      label: t("tabs.discover"),
    },
    {
      count: managedCount,
      id: "tracked",
      label: t("tabs.tracked"),
    },
  ];

  return (
    <div className="flex min-w-0 flex-wrap items-stretch justify-between gap-x-3 border-b border-border">
      <nav
        aria-label={t("tabsAria")}
        className="flex min-h-12 max-w-full flex-none gap-1 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={tabTriggerClassName(active)}
              href={tabHref(tab.id)}
              key={tab.id}
            >
              <span className={cn("inline-flex items-center gap-2")}>
                <span>{tab.label}</span>
                {tab.count !== undefined ? (
                  <span className={tabCountClassName}>{format.number(tab.count)}</span>
                ) : null}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="my-2 ml-auto flex max-w-full flex-wrap items-center gap-2 self-center">
        <Link
          className="inline-flex min-h-8 items-center gap-1.5 rounded-control border border-border-control bg-bg-elev px-2.5 text-xs font-semibold text-fg-muted outline-none transition-colors hover:border-border-control-hover hover:text-accent-text focus-visible:border-accent focus-visible:text-accent-text"
          href={appPath(projectRef, "settings", "competitors")}
        >
          <GearSix aria-hidden size={13} weight="regular" />
          <span>{t("manageInSettings")}</span>
        </Link>
        {canCreate ? (
          <AddCompetitorAction
            canCreate
            projectDomain={projectDomain}
            projectId={projectId}
            projectRef={projectRef}
            suggestions={suggestions}
          />
        ) : null}
      </div>
    </div>
  );
}
