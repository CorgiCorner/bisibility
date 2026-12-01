"use client";

import { KeywordMarketField } from "@/components/keywords/KeywordMarketField";
import {
  ScheduleAssignment,
  type ScheduleAssignmentSchedule,
} from "@/components/markets/blocks/ScheduleAssignment";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import type { SerpDevice } from "@/lib/serp/constants";
import { useTranslations } from "next-intl";
import type { Ref } from "react";
import { AddKeywordDeviceChips } from "./AddKeywordDeviceChips";

export type AddKeywordTrackingMarket = ProjectMarketsView["markets"][number];

type AddKeywordTrackingControlsProps = {
  devices: readonly SerpDevice[];
  /** Rows this submission would create: keywords x markets x devices. */
  fixed: number;
  /** Distinct keywords typed, which the schedule sentence must not confuse with rows. */
  keywordCount: number;
  locationKeys: readonly string[];
  marketControlRef?: Ref<HTMLButtonElement>;
  markets: readonly AddKeywordTrackingMarket[];
  onChange: (value: { devices: SerpDevice[]; locationKeys: string[] }) => void;
  onNewMarket?: () => void;
  onScheduleChange: (scheduleId: string | null) => void;
  onNewSchedule?: () => void;
  scheduleId: string | null;
  schedules: readonly ScheduleAssignmentSchedule[];
  showSchedule?: boolean;
};

export function AddKeywordTrackingControls({
  devices,
  fixed,
  keywordCount,
  locationKeys,
  marketControlRef,
  markets,
  onChange,
  onNewMarket,
  onScheduleChange,
  onNewSchedule,
  scheduleId,
  schedules,
  showSchedule = true,
}: Readonly<AddKeywordTrackingControlsProps>) {
  const t = useTranslations("projectRankTracker.keywordImport.management.add");
  return (
    <>
      <KeywordMarketField
        controlRef={marketControlRef}
        emptyHint={t("startWithMarket")}
        label={t("markets")}
        markets={markets}
        multiple
        onChange={(keys) => onChange({ devices: [...devices], locationKeys: keys })}
        onNewMarket={onNewMarket}
        values={locationKeys}
      />
      {markets.some(
        (market) => market.status === "paused" && locationKeys.includes(market.canonicalKey),
      ) ? (
        <p className="m-0 text-[12px] text-fg-muted" role="status">
          {t("pausedMarketsHint")}
        </p>
      ) : null}
      <AddKeywordDeviceChips
        devices={devices}
        onChange={(next) => onChange({ devices: next, locationKeys: [...locationKeys] })}
      />
      {showSchedule ? (
        <ScheduleAssignment
          fixed={fixed}
          keywordCount={keywordCount}
          onChange={onScheduleChange}
          onNewSchedule={onNewSchedule}
          schedules={schedules}
          selectedId={scheduleId}
        />
      ) : null}
    </>
  );
}
