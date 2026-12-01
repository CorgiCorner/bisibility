"use client";

import { tabCountClassName, tabTriggerClassName } from "@/components/ui/Tabs";
import { type RankTrackerTab, rankTrackerTabPath } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

type RankTrackerTabsProps = {
  actions?: ReactNode;
  activeTab: RankTrackerTab;
  projectRef: string;
  savedCount: number;
  trackedCount: number;
};

export function RankTrackerTabs({
  actions,
  activeTab,
  projectRef,
  savedCount,
  trackedCount,
}: Readonly<RankTrackerTabsProps>) {
  const format = useFormatter();
  const t = useTranslations("projectRankTracker.tabs");
  const trackedActive = activeTab === "tracked";
  const savedActive = activeTab === "saved";
  const tabContentClassName = cn(
    "inline-flex items-center gap-2",
    actions && "translate-y-px self-end",
  );

  return (
    <div className="flex min-w-0 flex-wrap items-stretch justify-between gap-x-3 border-b border-border">
      <nav
        aria-label={t("navigationAriaLabel")}
        className="flex min-h-13 max-w-full flex-none gap-1"
      >
        <Link
          aria-current={trackedActive ? "page" : undefined}
          aria-label={t("trackedAriaLabel", { count: trackedCount })}
          className={tabTriggerClassName(trackedActive)}
          href={rankTrackerTabPath(projectRef, "tracked")}
        >
          <span className={tabContentClassName}>
            <span>{t("tracked")}</span>
            <span className={tabCountClassName}>{format.number(trackedCount)}</span>
          </span>
        </Link>
        <Link
          aria-current={savedActive ? "page" : undefined}
          aria-label={t("savedAriaLabel", { count: savedCount })}
          className={tabTriggerClassName(savedActive)}
          href={rankTrackerTabPath(projectRef, "saved")}
        >
          <span className={tabContentClassName}>
            <span>{t("saved")}</span>
            <span className={tabCountClassName}>{format.number(savedCount)}</span>
          </span>
        </Link>
      </nav>
      {actions ? (
        <div className="my-2 ml-auto flex max-w-full shrink-0 self-center">{actions}</div>
      ) : null}
    </div>
  );
}
