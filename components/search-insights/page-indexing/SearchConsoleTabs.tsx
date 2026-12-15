"use client";

import { CompactBadge, compactBadgeClassName } from "@/components/ui/Pill";
import { revealTab, TabStrip, tabCountClassName, tabTriggerClassName } from "@/components/ui/Tabs";
import {
  SEARCH_CONSOLE_TAB_ORDER,
  type SearchConsoleTabId,
  searchConsoleTabHref,
} from "@/lib/search-index/ui-model";
import { cn } from "@/lib/ui/cn";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

export function SearchConsoleTabs({
  active,
  base,
  query,
  notIndexed,
  platformProperty = false,
}: Readonly<{
  active: SearchConsoleTabId;
  base: string;
  query: string;
  notIndexed: number | null;
  platformProperty?: boolean;
}>) {
  const t = useTranslations("projectSearchInsights.indexing");
  const format = useFormatter();
  const aiSearch = useTranslations("shared.aiSearch");
  return (
    <nav aria-label={t("navigation")} className="min-w-0">
      <TabStrip bordered>
        <div className="flex w-max gap-1">
          {SEARCH_CONSOLE_TAB_ORDER.map((tabId) => {
            if (tabId === "performance") {
              return (
                <Link
                  aria-current={active === "performance" ? "page" : undefined}
                  className={tabTriggerClassName(active === "performance")}
                  href={searchConsoleTabHref(base, query, "performance")}
                  key={tabId}
                  ref={active === "performance" ? revealTab : undefined}
                >
                  {t("performance")}
                </Link>
              );
            }
            if (tabId === "ai-search") {
              return (
                <Link
                  aria-current={active === "ai-search" ? "page" : undefined}
                  className={tabTriggerClassName(active === "ai-search")}
                  href={searchConsoleTabHref(base, query, "ai-search")}
                  key={tabId}
                  ref={active === "ai-search" ? revealTab : undefined}
                >
                  {t("aiSearch")} <CompactBadge>{aiSearch("new")}</CompactBadge>
                </Link>
              );
            }
            if (tabId === "page-indexing") {
              return (
                <Link
                  aria-current={active === "page-indexing" ? "page" : undefined}
                  aria-label={
                    notIndexed === null
                      ? undefined
                      : t("notIndexedCount", { maturity: t("maturityBadge"), count: notIndexed })
                  }
                  className={cn(
                    tabTriggerClassName(active === "page-indexing"),
                    platformProperty && "opacity-60",
                  )}
                  href={searchConsoleTabHref(base, query, "page-indexing")}
                  key={tabId}
                  ref={active === "page-indexing" ? revealTab : undefined}
                >
                  <span>{t("title")}</span>{" "}
                  <span className={compactBadgeClassName}>{t("maturityBadge")}</span>
                  {notIndexed !== null ? (
                    <span className={tabCountClassName} title={t("groups.not_indexed")}>
                      {format.number(notIndexed)}
                    </span>
                  ) : null}
                </Link>
              );
            }
            return (
              <Link
                aria-current={active === "sitemaps" ? "page" : undefined}
                className={cn(
                  tabTriggerClassName(active === "sitemaps"),
                  platformProperty && "opacity-60",
                )}
                href={searchConsoleTabHref(base, query, "sitemaps")}
                key={tabId}
                ref={active === "sitemaps" ? revealTab : undefined}
              >
                {t("sitemaps")}
              </Link>
            );
          })}
        </div>
      </TabStrip>
    </nav>
  );
}
