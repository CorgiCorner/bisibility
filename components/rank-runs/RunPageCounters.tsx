import { Button } from "@/components/ui/Button";
import { useLocale, useTranslations } from "next-intl";
import { deferralDetail } from "./deferral-reason-copy";
import type { RunPageSummary } from "./RunPageModel";
import type { RunPageData } from "./RunPageTypes";

type RunPageCountersProps = {
  allTargetsUnconfirmed: boolean;
  onShowReviewTargets: () => void;
  run: RunPageData;
  summary: RunPageSummary;
};

function width(value: number, total: number): string {
  return `${total ? (value / total) * 100 : 0}%`;
}

export function RunPageCounters({
  allTargetsUnconfirmed,
  onShowReviewTargets,
  run,
  summary,
}: Readonly<RunPageCountersProps>) {
  const locale = useLocale();
  const t = useTranslations("projectRuns.rankRuns");
  if (summary.planned) return null;

  return (
    <section
      aria-label={t("runCounters")}
      className="min-w-0 rounded-card border border-border bg-bg-elev p-4"
    >
      {summary.skipped ? (
        <p className="m-0 text-[12.5px] leading-[1.55] text-fg">{summary.skippedLine}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <p className="m-0 text-[11.5px] leading-[1.6] text-fg">{summary.matchedLine}</p>
            {allTargetsUnconfirmed ? (
              <p className="m-0 text-[11.5px] leading-[1.6] text-fg-muted">
                {t("counters.unconfirmedTargets", { count: run.counts.skipped })}
              </p>
            ) : run.counts.skipped > 0 ? (
              <Button
                aria-controls="run-page-targets-table"
                onClick={onShowReviewTargets}
                size="xs"
                variant="secondary"
              >
                {t("counters.showReviewTargets", { count: run.counts.skipped })}
              </Button>
            ) : null}
          </div>
          <div
            aria-label={t("progressAria", { progress: summary.progressLabel })}
            aria-valuemax={run.counts.total}
            aria-valuemin={0}
            aria-valuenow={summary.processed}
            className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-meter-track"
            role="progressbar"
          >
            <span
              className="h-full bg-green"
              style={{ width: width(run.counts.completed, run.counts.total) }}
            />
            <span
              className="h-full bg-red"
              style={{ width: width(run.counts.failed, run.counts.total) }}
            />
            <span
              className="h-full bg-yellow"
              style={{ width: width(run.counts.deferred, run.counts.total) }}
            />
            <span
              className="h-full bg-fg-muted"
              style={{ width: width(run.counts.cancelled + run.counts.skipped, run.counts.total) }}
            />
          </div>
          <p className="mb-0 mt-1.5 text-[10.5px] tabular-nums text-fg-muted">
            {summary.progressLabel}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-[18px] sm:grid-cols-4">
            {summary.counters.map((counter) => (
              <div key={counter.kind}>
                <span className="block text-[10.5px] font-semibold uppercase tracking-[0.05em] text-fg-muted">
                  {counter.label}
                </span>
                <span className="mt-1 block text-xl font-semibold leading-none tabular-nums text-fg">
                  {new Intl.NumberFormat(locale).format(counter.count)}
                </span>
                <span className="mt-[5px] block text-[10px] leading-[1.5] text-fg-muted">
                  {counter.note}
                </span>
                {counter.kind === "deferred" && run.sharedDeferralCode ? (
                  <span className="mt-1 block text-[10px] leading-[1.45] text-fg-muted">
                    {deferralDetail(run.sharedDeferralCode, t)}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
