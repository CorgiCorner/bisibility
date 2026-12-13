"use client";

import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { Tabs } from "@/components/ui/Tabs";
import type { LoadAiSearchBreakdownAction } from "@/lib/actions/search-insights-ai";
import type { SearchInsightsAiSearchType } from "@/lib/search-insights/constants";
import type {
  AiSearchPageRow,
  AiSearchPeriodDays,
} from "@/lib/search-insights/queries/ai-search-model";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { type AiSearchLiveState, AiSearchLiveTable } from "./AiSearchLiveTable";
import { AiSearchPagesTable } from "./AiSearchTable";

type BreakdownTab = "countries" | "devices" | "pages";
const liveDimension = { countries: "country", devices: "device" } as const;

export type AiSearchBreakdownCardProps = {
  days: AiSearchPeriodDays;
  /** Live breakdowns need the active connection; archived properties show stored pages only. */
  liveAvailable: boolean;
  loadAction: LoadAiSearchBreakdownAction;
  pageLimit: number;
  pages: readonly AiSearchPageRow[];
  pagesReady: boolean;
  projectId: string;
  property: string;
  searchType: SearchInsightsAiSearchType;
};

export function AiSearchBreakdownCard(props: AiSearchBreakdownCardProps) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  const panelId = useId();
  const [tab, setTab] = useState<BreakdownTab>("pages");
  const [live, setLive] = useState<AiSearchLiveState>({ status: "loading" });
  const request = useRef(0);

  async function loadLive(next: keyof typeof liveDimension) {
    const id = ++request.current;
    setLive({ status: "loading" });
    try {
      const result = await props.loadAction({
        days: props.days,
        dimension: liveDimension[next],
        projectId: props.projectId,
        property: props.property,
        searchType: props.searchType,
      });
      if (request.current === id) setLive(result);
    } catch {
      if (request.current === id) setLive({ status: "failed" });
    }
  }

  function changeTab(next: BreakdownTab) {
    if (next === tab) return;
    setTab(next);
    if (next !== "pages" && props.liveAvailable) void loadLive(next);
  }

  return (
    <Card className="flex min-w-0 flex-col gap-3 px-5 py-4.5" size="md">
      <SectionTitle>{t("breakdownTitle")}</SectionTitle>
      <Tabs
        ariaLabel={t("breakdownTitle")}
        onChange={changeTab}
        options={[
          { label: t("tabPages"), value: "pages" },
          { label: t("tabCountries"), value: "countries" },
          { label: t("tabDevices"), value: "devices" },
        ]}
        panelId={panelId}
        value={tab}
      />
      <div
        aria-labelledby={`${panelId}-${tab}-tab`}
        className="min-w-0"
        id={panelId}
        role="tabpanel"
      >
        {tab === "pages" ? (
          <div className="flex flex-col gap-3">
            <AiSearchPagesTable
              pages={props.pages}
              pagesReady={props.pagesReady}
              showWebShare={props.searchType === "web"}
            />
            {props.pages.length >= props.pageLimit ? (
              <p className="m-0 text-ui-caption text-fg-muted">
                {t("pagesLimit", { count: format.number(props.pageLimit) })}
              </p>
            ) : null}
          </div>
        ) : props.liveAvailable ? (
          <AiSearchLiveTable
            dimension={liveDimension[tab]}
            onRetry={() => void loadLive(tab)}
            state={live}
          />
        ) : (
          <p className="m-0 px-1 py-6 text-ui-body text-fg-muted">{t("liveUnavailable")}</p>
        )}
      </div>
    </Card>
  );
}
