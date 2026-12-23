"use client";

import { useDateDisplay } from "@/components/dates/DateFormatProvider";
import { Button } from "@/components/ui/Button";
import { SkeletonBar } from "@/components/ui/LoadingSkeleton";
import { StatusChip } from "@/components/ui/StatusChip";
import { isoDayKey } from "@/lib/challenge-report/day-key";
import { formatDisplayDate } from "@/lib/dates/format";
import {
  isWeakSpot,
  type KeywordSerpResult,
  type KeywordSerpStrength,
  type WeakSpotThreshold,
  weakSpotSummary,
} from "@/lib/keyword-research/weak-spots";
import { GlobeIcon as Globe } from "@phosphor-icons/react/dist/csr/Globe";
import { useTranslations } from "next-intl";
import { ResearchWeakSpotsNotice } from "./ResearchWeakSpotsNotice";
import { noticeBelongsToKeyword, type WeakSpotControls } from "./weak-spot-controls";

export function WeakSpotCell({
  running = false,
  serpStrength,
  threshold,
}: Readonly<{
  running?: boolean;
  serpStrength?: KeywordSerpStrength;
  threshold: WeakSpotThreshold;
}>) {
  const t = useTranslations("projectResearch.weakSpots");
  if (running) {
    return (
      <span className="block">
        {/* Checked rows are usually selected, and the default bar vanishes on that fill. */}
        <SkeletonBar aria-hidden="true" className="h-3.5 w-24 bg-fg-muted/30" />
        <span className="sr-only">{t("running")}</span>
      </span>
    );
  }
  const summary = weakSpotSummary(serpStrength, threshold);
  if (summary?.firstPosition == null) {
    return (
      <span className="text-[11.5px] text-fg-muted">
        {!summary ? t("unchecked") : summary.unknownCount > 0 ? t("unknown") : t("none")}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <StatusChip dot={false} label={t("count", { count: summary.count })} tone="positive" />
      <span className="whitespace-nowrap text-[11.5px] text-fg-muted">
        {t("from", { position: String(summary.firstPosition) })}
      </span>
    </span>
  );
}

function SitePill({
  result,
  threshold,
}: Readonly<{ result: KeywordSerpResult; threshold: WeakSpotThreshold }>) {
  const t = useTranslations("projectResearch.weakSpots");
  if (result.own) return <StatusChip dot={false} label={t("own")} tone="neutral" />;
  if (!isWeakSpot(result, threshold)) return <span />;
  return <StatusChip dot={false} label={t("weak")} tone="positive" />;
}

function CheckedSites({
  strength,
  threshold,
}: Readonly<{ strength: KeywordSerpStrength; threshold: WeakSpotThreshold }>) {
  const t = useTranslations("projectResearch.weakSpots");
  const display = useDateDisplay();
  const summary = weakSpotSummary(strength, threshold);
  if (!summary) return null;
  const checkedOn = formatDisplayDate(
    isoDayKey(display.timeZone, new Date(strength.checkedAt)),
    display,
  );
  const verdict =
    summary.firstPosition !== null
      ? t("verdict", { count: summary.count, position: String(summary.firstPosition) })
      : summary.unknownCount > 0
        ? t("verdictUnknown", { count: summary.unknownCount })
        : strength.results.length === 0
          ? t("none")
          : t("hard");
  return (
    <>
      <p className="mb-0 mt-2 text-[13px] font-semibold leading-5 text-fg">{verdict}</p>
      {strength.results.length > 0 ? (
        <ol className="m-0 mt-2 grid list-none p-0">
          {strength.results.map((result) => (
            <li
              className="grid min-h-9 grid-cols-[18px_minmax(0,1fr)_auto_36px] items-center gap-2 border-b border-border py-1.5 text-[12.5px] last:border-b-0"
              key={result.position}
            >
              <span className="text-right tabular-nums text-fg-muted">{result.position}</span>
              <span className="text-fg [overflow-wrap:anywhere]">
                {result.domain ?? <span className="text-fg-muted">{t("address")}</span>}
              </span>
              <SitePill result={result} threshold={threshold} />
              <span className="text-right tabular-nums text-fg-muted">
                {result.domainRank ?? (
                  <>
                    <span aria-hidden="true">-</span>
                    <span className="sr-only">{t("unknown")}</span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <p className="mb-0 mt-2 text-[11px] leading-5 text-fg-muted">
        {t("caption", { date: checkedOn })}
      </p>
    </>
  );
}

export function ResearchWeakSpots({
  controls,
  keyword,
  projectId,
  serpStrength,
  threshold,
}: Readonly<{
  controls?: WeakSpotControls;
  keyword: string;
  projectId?: string;
  serpStrength?: KeywordSerpStrength;
  threshold: WeakSpotThreshold;
}>) {
  const t = useTranslations("projectResearch.weakSpots");
  if (!controls && !serpStrength) return null;
  const notice = noticeBelongsToKeyword(controls?.notice ?? null, keyword)
    ? controls?.notice
    : null;
  return (
    <section className="mt-5">
      <h3 className="m-0 text-[10px] font-semibold uppercase tracking-[0.5px] text-fg-muted">
        {t("title")}
      </h3>
      {serpStrength ? (
        <CheckedSites strength={serpStrength} threshold={threshold} />
      ) : (
        <p className="mb-0 mt-2 text-[12.5px] leading-5 text-fg-muted">{t("hint")}</p>
      )}
      {controls ? (
        <Button
          className="mt-3"
          disabled={controls.busy}
          loading={controls.running?.has(keyword)}
          onClick={() =>
            controls.check([keyword], {
              fresh: Boolean(serpStrength && !serpStrength.ranksMissing),
            })
          }
          size="sm"
          startIcon={<Globe size={14} weight="regular" />}
          variant="secondary"
        >
          {serpStrength ? t("again") : t("check")}
        </Button>
      ) : null}
      {controls && notice ? (
        <div className="mt-3">
          <ResearchWeakSpotsNotice
            notice={notice}
            onDismiss={controls.dismissNotice}
            projectId={projectId}
          />
        </div>
      ) : null}
    </section>
  );
}
