"use client";

import { LocalizedMeasurementHelp } from "@/components/measurement-help/LocalizedMeasurementHelp";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { projectRunRankCheckPath, projectRunsPath } from "@/lib/routing/project-runs-path";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { OverviewKpi, OverviewView } from "./types";

export function OverviewCoverageSummary({
  report,
  emptyProject,
  kpis,
  projectRef,
}: Readonly<{
  report: Pick<OverviewView["qualityReport"], "counts" | "asOf">;
  emptyProject: boolean;
  kpis: readonly OverviewKpi[];
  projectRef: string;
}>) {
  const t = useTranslations("shared.dashboardLayout");
  const format = useFormatter();
  const { expected, measured } = report.counts;
  if (expected > 0 && measured === 0) {
    const failure = kpis
      .map(({ delta }) => delta)
      .find((delta) => delta.kind === "firstCheckFailed");
    const runId = failure?.runPublicId;
    return (
      <Card className="flex min-w-0 flex-wrap items-center gap-3" data-overview-coverage>
        <div className="min-w-0 flex-[1_1_24rem]">
          <SectionTitle>{t("rankingEmptyTitle")}</SectionTitle>
          <p className="mt-1 text-sm text-fg-muted">
            {t(failure ? "rankingEmptyFailed" : "rankingEmptyWaiting")}
          </p>
        </div>
        {failure ? (
          <Button
            asChild
            className="max-w-full whitespace-normal break-words"
            size="sm"
            variant="secondary"
          >
            <Link
              href={
                runId
                  ? projectRunRankCheckPath(projectRef, runId)
                  : projectRunsPath(projectRef, {
                      view: "runs",
                      source: "rank_checks",
                      status: "failed",
                    })
              }
              prefetch={false}
            >
              {t(runId ? "rankingEmptyRunDetails" : "rankingEmptyFailedRuns")}
            </Link>
          </Button>
        ) : null}
      </Card>
    );
  }
  const message =
    expected === 0
      ? t(emptyProject ? "coverageEmpty" : "coverageFilteredEmpty")
      : t("coverageSummary", {
          measured: format.number(measured),
          expected: format.number(expected),
        });
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-6 text-fg-muted"
      data-overview-coverage
    >
      <div className="flex min-w-0 max-w-full items-start gap-2" data-coverage-message>
        <p className="m-0 min-w-0">{message}</p>
        <LocalizedMeasurementHelp
          metricId="data_quality"
          definitionVersion="help-v1"
          report={{ counts: report.counts }}
        />
      </div>
      {measured > 0 ? (
        <time className="sm:ml-1" dateTime={report.asOf}>
          {format.dateTime(new Date(report.asOf), { dateStyle: "medium", timeStyle: "short" })}
        </time>
      ) : null}
    </div>
  );
}
