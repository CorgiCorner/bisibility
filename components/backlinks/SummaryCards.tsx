"use client";

import { Sparkline } from "@/components/charts/Sparkline";
import { useDateFormat } from "@/components/dates/DateFormatProvider";
import type { BacklinksHistoryMonth, BacklinksSummary } from "@/lib/backlinks/types";
import { formatDateRange } from "@/lib/dates/format";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { useFormatter, useTranslations } from "next-intl";
import { backlinksSpamTone } from "./backlinks-table-model";
import { historyFooter, latestHistoryDeltas, summaryTrends } from "./summary-cards-model";

type SummaryCardsProps = {
  history: BacklinksHistoryMonth[];
  historyUnavailable?: boolean;
  summary: BacklinksSummary;
};

const cardClass = "min-w-0 rounded-card border border-border bg-bg-elev px-4.5 py-4";
const labelClass = "font-sans text-[11px] font-medium text-fg-muted";

function DeltaBadge({ value }: Readonly<{ value: number }>) {
  const t = useTranslations("projectBacklinks.workspace.summary");
  if (value === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-bg-subtle px-2 py-0.5 font-sans tabular-nums text-[10.5px] font-medium text-fg-muted">
        {t("delta", { sign: "", value: 0 })}
      </span>
    );
  }
  const positive = value > 0;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-sans tabular-nums text-[10.5px] font-semibold ${
        positive ? "bg-green/10 text-green-text" : "bg-red/10 text-red-text"
      }`}
    >
      <ArrowUpRight
        aria-hidden
        className={positive ? "" : "rotate-90"}
        size={10}
        weight="regular"
      />
      {t("delta", { sign: positive ? "+" : "", value })}
    </span>
  );
}

function TotalMetric({
  color,
  data,
  delta,
  label,
  value,
}: Readonly<{
  color: string;
  data: number[];
  delta: number | null;
  label: string;
  value: number;
}>) {
  const t = useTranslations("projectBacklinks.workspace.summary");
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className={labelClass}>{label}</span>
        {delta !== null ? <DeltaBadge value={delta} /> : null}
      </div>
      <strong className="font-sans text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg">
        {t("value", { value })}
      </strong>
      <Sparkline
        ariaLabel={t("trendAria", { label })}
        color={color}
        data={data}
        height={44}
        responsive
      />
    </div>
  );
}

function MonthlyBars({ history }: Readonly<{ history: BacklinksHistoryMonth[] }>) {
  const t = useTranslations("projectBacklinks.workspace.summary");
  const maximum = Math.max(1, ...history.flatMap((month) => [month.newLinks, month.lostLinks]));
  return (
    <div
      aria-label={t("monthlyAria")}
      className="grid min-h-[150px] items-center gap-1"
      role="img"
      style={{ gridTemplateColumns: `repeat(${Math.max(1, history.length)}, minmax(0, 1fr))` }}
    >
      {history.map((month) => {
        const newHeight = month.newLinks > 0 ? Math.max(3, (month.newLinks / maximum) * 58) : 0;
        const lostHeight = month.lostLinks > 0 ? Math.max(3, (month.lostLinks / maximum) * 58) : 0;
        return (
          <div className="grid h-[128px] grid-rows-2" key={month.month}>
            <span className="flex items-end justify-center border-b border-border">
              {newHeight > 0 ? (
                <span
                  className="w-[18px] rounded-t-[2px] bg-green/70"
                  style={{ height: `${newHeight}px` }}
                />
              ) : null}
            </span>
            <span className="flex items-start justify-center">
              {lostHeight > 0 ? (
                <span
                  className="w-[18px] rounded-b-[2px] bg-red/65"
                  style={{ height: `${lostHeight}px` }}
                />
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function NewLostCard({ history }: Readonly<{ history: BacklinksHistoryMonth[] }>) {
  const t = useTranslations("projectBacklinks.workspace.summary");
  const dateFormat = useDateFormat();
  const footer = historyFooter(history);
  const biggestLossMonth = footer.biggestLossMonth
    ? formatDateRange(`${footer.biggestLossMonth}-01`, `${footer.biggestLossMonth}-01`, dateFormat)
    : t("notAvailable");
  return (
    <section className={`${cardClass} grid content-start gap-2.5`} aria-label={t("newLostAria")}>
      <div className="flex items-center justify-between gap-3">
        <span className={labelClass}>{t("newLost")}</span>
        <span className="flex gap-3.5 text-[11.5px] text-fg-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[9px] w-[9px] rounded-control bg-green/75" /> {t("new")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[9px] w-[9px] rounded-control bg-red/70" /> {t("lost")}
          </span>
        </span>
      </div>
      <MonthlyBars history={history} />
      <div
        className="grid text-center font-sans tabular-nums text-[9px] text-fg-muted"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, history.length)}, minmax(0, 1fr))` }}
      >
        {history.map((month) => (
          <span key={month.month}>
            {formatDateRange(`${month.month}-01`, `${month.month}-01`, dateFormat)}
          </span>
        ))}
      </div>
      {history.length > 0 ? (
        <p className="m-0 border-t border-border pt-2 text-[12px] text-fg-muted">
          {t("net")}{" "}
          <strong
            className={`font-sans tabular-nums ${footer.net > 0 ? "text-green-text" : footer.net < 0 ? "text-red-text" : "text-fg"}`}
          >
            {t("signedValue", { sign: footer.net > 0 ? "+" : "", value: footer.net })}
          </strong>{" "}
          {history.length === 12
            ? t("lossSummary", { loss: footer.biggestLoss, month: biggestLossMonth })
            : t("lossSummaryMonths", {
                loss: footer.biggestLoss,
                month: biggestLossMonth,
                months: history.length,
              })}
        </p>
      ) : null}
    </section>
  );
}

function spamDotTone(score: number) {
  const tone = backlinksSpamTone(score);
  if (tone === "high") return "bg-red";
  if (tone === "medium") return "bg-yellow";
  return "bg-green";
}

function ProfileHealth({ summary }: Readonly<{ summary: BacklinksSummary }>) {
  const t = useTranslations("projectBacklinks.workspace.summary");
  const format = useFormatter();
  const rows = [
    [t("domainRank"), t("value", { value: summary.domainRank })],
    [
      t("targetSpam"),
      format.number(summary.spamScore, { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
    ],
    [t("dofollowLinks"), format.number(summary.dofollowPct / 100, { style: "percent" })],
    [t("referringPages"), t("value", { value: summary.referringPages })],
    [t("brokenBacklinks"), t("value", { value: summary.brokenBacklinks })],
    [t("brokenPages"), t("value", { value: summary.brokenPages })],
  ] as const;
  return (
    <section className={`${cardClass} flex flex-col`} aria-label={t("healthAria")}>
      <span className={`${labelClass} mb-1.5`}>{t("health")}</span>
      {rows.map(([label, value], index) => (
        <div
          className={`flex items-center justify-between gap-2 py-2 ${
            index === rows.length - 1 ? "" : "border-b border-border"
          }`}
          key={label}
        >
          <span className="text-[13px] text-fg-muted">{label}</span>
          <strong className="inline-flex items-center gap-1.5 font-sans tabular-nums text-[13.5px]">
            {label === t("targetSpam") ? (
              <span className={`h-[7px] w-[7px] rounded-full ${spamDotTone(summary.spamScore)}`} />
            ) : null}
            {value}
          </strong>
        </div>
      ))}
      <p className="mb-0 mt-auto pt-2 text-[12px] leading-5 text-fg-muted">{t("healthNote")}</p>
    </section>
  );
}

export function SummaryCards({
  history,
  historyUnavailable,
  summary,
}: Readonly<SummaryCardsProps>) {
  const t = useTranslations("projectBacklinks.workspace.summary");
  const hasHistory = !historyUnavailable && history.length > 0;
  const deltas = latestHistoryDeltas(history);
  const trends = summaryTrends(history, summary.backlinksTotal, summary.referringDomainsTotal);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,.95fr)]">
      <section className={`${cardClass} grid gap-3.5`} aria-label={t("totalsAria")}>
        <TotalMetric
          color="var(--accent)"
          data={trends.backlinks}
          delta={hasHistory ? deltas.backlinks : null}
          label={t("backlinks")}
          value={summary.backlinksTotal}
        />
        <div className="border-t border-border pt-3">
          <TotalMetric
            color="var(--fg-muted)"
            data={trends.referringDomains}
            delta={hasHistory ? deltas.referringDomains : null}
            label={t("referringDomains")}
            value={summary.referringDomainsTotal}
          />
        </div>
      </section>
      {hasHistory ? <NewLostCard history={history} /> : null}
      <ProfileHealth summary={summary} />
    </div>
  );
}
