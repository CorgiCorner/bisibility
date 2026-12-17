"use client";

import { useTranslations } from "next-intl";

export type HealthTrendPoint = {
  capturedAt: string;
  healthScore: number;
};

export function healthScoreDeltaFromTrend(points?: readonly HealthTrendPoint[]): number | null {
  if (!points || points.length < 2) return null;
  return points[points.length - 1].healthScore - points[points.length - 2].healthScore;
}

export function isSiteAuditCapacityDenial(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "plan_limit_reached" || error.code === "subscription_required")
  );
}

export function SiteAuditHealthTrend({
  points,
}: Readonly<{
  points?: readonly HealthTrendPoint[];
}>) {
  const t = useTranslations("projectSiteAudit.healthStrip");
  if (!points || points.length < 2) return null;

  const width = 96;
  const height = 24;
  const pad = 2;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const coords = points.map((point, index) => {
    const x = pad + (index / (points.length - 1)) * innerW;
    const clamped = Math.max(0, Math.min(100, point.healthScore));
    const y = pad + ((100 - clamped) / 100) * innerH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      aria-label={t("trendLabel")}
      className="h-6 w-24 shrink-0 overflow-visible"
      role="img"
      viewBox={`0 0 ${width} ${height}`}
    >
      <polyline
        fill="none"
        points={coords.join(" ")}
        stroke="var(--accent)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
      />
    </svg>
  );
}
