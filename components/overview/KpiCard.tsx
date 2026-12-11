"use client";

import { LocalizedMeasurementHelp } from "@/components/measurement-help/LocalizedMeasurementHelp";
import { ProjectSparkline } from "@/components/projects/ProjectSparkline";
import { projectRunRankCheckPath } from "@/lib/routing/project-runs-path";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { KpiDeltaTone, OverviewKpi, OverviewView } from "./types";

export type KpiCardProps = OverviewKpi & {
  projectRef?: string;
  visibilityCoverage?: OverviewView["visibilityCoverage"];
  qualityReport?: OverviewView["qualityReport"];
  sparkline?: number[];
  sparklineBounds?: readonly [number, number];
  sparklineTone?: "accent" | "blue" | "green" | "purple";
  reserveSparklineSpace?: boolean;
};

const deltaToneClassName = {
  positive: "text-green-text",
  negative: "text-red-text",
  neutral: "text-fg-muted",
} satisfies Record<KpiDeltaTone, string>;

const deltaPillToneClassName = {
  positive: "rounded bg-green-text/10 px-1.5 py-0.5 text-green-text",
  negative: "rounded bg-red-text/10 px-1.5 py-0.5 text-red-text",
  neutral: "text-fg-muted",
} satisfies Record<KpiDeltaTone, string>;

function labelCopy(
  t: ReturnType<typeof useTranslations<"projectDashboard.kpis">>,
  id: OverviewKpi["id"],
) {
  if (id === "averagePosition") return t("averagePosition");
  if (id === "trackedKeywords") return t("trackedKeywords");
  if (id === "inTop10") return t("inTop10");
  return t("visibility");
}

function deltaCopy(
  t: ReturnType<typeof useTranslations<"projectDashboard.kpis">>,
  delta: OverviewKpi["delta"],
) {
  if (delta.kind === "averageComparison") {
    return t("averageComparison", {
      direction: delta.value > 0 ? "up" : delta.value < 0 ? "down" : "unchanged",
      value: Math.abs(delta.value),
    });
  }
  if (delta.kind === "countThisMonth") return t("countThisMonth", { value: delta.value });
  if (delta.kind === "countChange") {
    return t("countChange", {
      direction: delta.value > 0 ? "positive" : delta.value < 0 ? "negative" : "unchanged",
      value: Math.abs(delta.value),
    });
  }
  if (delta.kind === "percentagePointChange") {
    return t("percentagePointChange", {
      direction: delta.value > 0 ? "positive" : delta.value < 0 ? "negative" : "unchanged",
      value: Math.abs(delta.value),
    });
  }
  if (delta.kind === "awaitingFirstCheck") return t("awaitingFirstCheck");
  if (delta.kind === "firstCheckFailed") return t("firstCheckFailed");
  if (delta.kind === "new") return t("new");
  if (delta.kind === "noNewThisMonth") return t("noNewThisMonth");
  if (delta.kind === "noRankedPositions") return t("noRankedPositions");
  return t("awaitingTop20");
}

export function KpiCard({
  value,
  delta,
  deltaTone,
  id,
  projectRef,
  visibilityCoverage,
  qualityReport,
  sparkline,
  sparklineBounds,
  sparklineTone = "blue",
  reserveSparklineSpace = false,
}: Readonly<KpiCardProps>) {
  const format = useFormatter();
  const t = useTranslations("projectDashboard.kpis");
  const label = labelCopy(t, id);
  const renderedDelta = deltaCopy(t, delta);
  const valueClassName = value === null ? "text-fg-muted/60" : "text-fg";
  const isPillDelta =
    deltaTone !== "neutral" &&
    (delta.kind === "averageComparison" ||
      delta.kind === "countThisMonth" ||
      delta.kind === "countChange" ||
      delta.kind === "percentagePointChange");
  const renderedValue =
    value === null
      ? "–"
      : id === "visibility"
        ? t("visibilityPercentage", { value })
        : id === "averagePosition"
          ? format.number(value, { maximumFractionDigits: 1, minimumFractionDigits: 1 })
          : format.number(value);
  const detail =
    id === "visibility" && visibilityCoverage
      ? t("visibilityDetail", {
          limited: visibilityCoverage.limited ? "true" : "false",
          measured: visibilityCoverage.measured,
          total: visibilityCoverage.total,
        })
      : undefined;

  return (
    <div className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5">
      <div className="flex items-center gap-1 text-[11px] font-medium text-fg-muted">
        <span className="min-w-0 whitespace-normal break-words">{label}</span>
        {id === "visibility" && qualityReport ? (
          <span className="inline-flex">
            <LocalizedMeasurementHelp
              metricId={qualityReport.metricId}
              definitionVersion={qualityReport.definitionVersion}
              report={qualityReport}
            />
          </span>
        ) : id === "averagePosition" ? (
          <span className="inline-flex">
            <LocalizedMeasurementHelp
              metricId="average_ranked_position"
              definitionVersion="help-v1"
            />
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-baseline gap-2">
        <span
          className={`bv-countup text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${valueClassName}`}
        >
          {renderedValue}
        </span>
        {delta.kind === "firstCheckFailed" && delta.runPublicId && projectRef ? (
          <Link
            className={`align-baseline font-sans tabular-nums text-[11px] font-medium underline-offset-2 hover:underline focus-visible:underline ${deltaToneClassName[deltaTone]}`}
            href={projectRunRankCheckPath(projectRef, delta.runPublicId)}
            prefetch={false}
          >
            {renderedDelta}
          </Link>
        ) : (
          <span
            className={`align-baseline font-sans tabular-nums text-[11px] font-medium leading-none ${
              isPillDelta ? deltaPillToneClassName[deltaTone] : deltaToneClassName[deltaTone]
            }`}
          >
            {renderedDelta}
          </span>
        )}
      </div>
      {sparkline && sparkline.length >= 2 ? (
        <ProjectSparkline bounds={sparklineBounds} tone={sparklineTone} values={sparkline} />
      ) : reserveSparklineSpace ? (
        <span aria-hidden className="h-7" />
      ) : null}
      {detail ? (
        <div className="font-sans tabular-nums text-[11px] leading-normal text-fg-muted">
          {detail}
        </div>
      ) : null}
    </div>
  );
}
