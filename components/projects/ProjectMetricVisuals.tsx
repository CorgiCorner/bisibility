"use client";

import { ProjectSparkline } from "@/components/projects/ProjectSparkline";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import Link from "next/link";

const CELL_CLASS =
  "group flex min-h-[118px] flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5 transition-colors hover:bg-bg-subtle/70";
const COMPACT_CELL_CLASS =
  "group flex min-h-[96px] flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5 transition-colors hover:bg-bg-subtle/70";
export const HERO_VALUE_CLASS =
  "text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg";
export const QUIET_VALUE_CLASS =
  "text-[21px] font-semibold leading-none tabular-nums text-fg-muted/50";

export function MetricCell({
  children,
  compact = false,
  href,
  label,
}: Readonly<{
  children: React.ReactNode;
  compact?: boolean;
  href: string;
  label: string;
}>) {
  return (
    <Link
      className={compact ? COMPACT_CELL_CLASS : CELL_CLASS}
      href={href}
      scroll={!href.includes("#")}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-fg-muted">
        <span>{label}</span>
        <ArrowUpRight
          aria-hidden
          className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          size={12}
          weight="regular"
        />
      </div>
      {children}
    </Link>
  );
}

export type TrendCellProps = {
  badge?: React.ReactNode;
  bounds?: readonly [number, number];
  compact?: boolean;
  hasValue: boolean;
  href: string;
  label: string;
  series: number[];
  tone: "blue" | "purple" | "green" | "accent";
  value: React.ReactNode;
};

export function MetricTrendCell({
  badge,
  bounds,
  compact,
  hasValue,
  href,
  label,
  series,
  tone,
  value,
}: Readonly<TrendCellProps>) {
  return (
    <MetricCell compact={compact} href={href} label={label}>
      <div className="flex flex-wrap items-baseline gap-1.5">
        <span className={hasValue ? HERO_VALUE_CLASS : QUIET_VALUE_CLASS}>{value}</span>
        {badge}
      </div>
      {series.length >= 2 ? (
        <ProjectSparkline bounds={bounds} tone={tone} values={series} />
      ) : (
        <span aria-hidden className="h-7" />
      )}
    </MetricCell>
  );
}

export function DeltaBadge({
  format,
  value,
}: Readonly<{ format: (n: number | null) => string; value: number | null }>) {
  if (value === null || value === 0) return null;
  const positive = value > 0;
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums ${
        positive ? "bg-green-text/10 text-green-text" : "bg-red-text/10 text-red-text"
      }`}
    >
      {positive ? `+${format(value)}` : format(value)}
    </span>
  );
}

export function PositionDeltaBadge({ value }: Readonly<{ value: number | null }>) {
  if (value === null || value === 0) return null;
  const improved = value > 0;
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums ${
        improved ? "bg-green-text/10 text-green-text" : "bg-red-text/10 text-red-text"
      }`}
    >
      {`${improved ? "▲" : "▼"}${Math.abs(value).toFixed(1)}`}
    </span>
  );
}

export function PartialAuditBadge({ label }: Readonly<{ label: string }>) {
  return (
    <span className="inline-flex items-center rounded bg-yellow/15 px-1.5 py-0.5 text-[11px] font-medium leading-none text-yellow-text">
      {label}
    </span>
  );
}

function healthStrokeColor(score: number, partial = false): string {
  if (partial) return "var(--yellow)";
  if (score >= 80) return "var(--green)";
  if (score >= 50) return "var(--yellow)";
  return "var(--red)";
}

export function HealthScoreRing({
  partial = false,
  score,
}: Readonly<{ partial?: boolean; score: number }>) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 10.5;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);

  return (
    <svg aria-hidden className="size-7 shrink-0 -rotate-90" viewBox="0 0 28 28">
      <circle
        cx="14"
        cy="14"
        fill="none"
        r={r}
        stroke="var(--border-strong)"
        strokeOpacity="0.6"
        strokeWidth="3"
      />
      <circle
        cx="14"
        cy="14"
        fill="none"
        r={r}
        stroke={healthStrokeColor(clamped, partial)}
        strokeDasharray={c}
        strokeDashoffset={offset}
        strokeLinecap="round"
        strokeWidth="3"
      />
    </svg>
  );
}

type DistributionLabels = {
  top3: string;
  top10: string;
  top20: string;
  pos21Plus: string;
};

export function TrackedDistributionBar({
  labels,
  pos21Plus,
  top11_20,
  top3,
  top4_10,
  total,
}: Readonly<{
  labels: DistributionLabels;
  pos21Plus: number;
  top11_20: number;
  top3: number;
  top4_10: number;
  total?: number;
}>) {
  const ranked = top3 + top4_10 + top11_20 + pos21Plus;
  const denominator = typeof total === "number" ? Math.max(ranked, total) : ranked;
  const unranked = Math.max(0, denominator - ranked);
  const buckets = [
    { count: top3, dotClass: "bg-green-text", label: labels.top3 },
    { count: top4_10, dotClass: "bg-[var(--blue)]", label: labels.top10 },
    { count: top11_20, dotClass: "bg-yellow-text", label: labels.top20 },
    { count: pos21Plus, dotClass: "bg-fg-muted/45", label: labels.pos21Plus },
  ];

  return (
    <div className="grid gap-1.5">
      {denominator > 0 ? (
        <div
          aria-hidden
          className="flex h-[3px] w-full overflow-hidden rounded-full bg-bg-inset gap-px"
        >
          {buckets.map((bucket) =>
            bucket.count > 0 ? (
              <span
                key={bucket.label}
                className={`h-full ${bucket.dotClass}`}
                style={{ width: `${(bucket.count / denominator) * 100}%` }}
              />
            ) : null,
          )}
          {unranked > 0 ? (
            <span
              className="h-full bg-border-control"
              style={{ width: `${(unranked / denominator) * 100}%` }}
            />
          ) : null}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10.5px] tabular-nums text-fg-muted">
        {buckets.map((bucket) => (
          <span key={bucket.label} className="inline-flex min-w-0 items-center gap-1">
            <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${bucket.dotClass}`} />
            <span className="truncate whitespace-nowrap">
              {bucket.label}: <span className="font-medium text-fg">{bucket.count}</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
