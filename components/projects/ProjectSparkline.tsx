import { useId } from "react";
import { resolveSparklineDomain } from "./sparkline-scale";

type SparklineTone = "accent" | "blue" | "green" | "purple";

const TONE_COLOR: Record<SparklineTone, string> = {
  accent: "var(--accent-solid)",
  blue: "var(--blue)",
  green: "var(--green)",
  purple: "var(--purple)",
};

export type ProjectSparklineProps = {
  values: number[];
  tone?: SparklineTone;
  bounds?: readonly [number, number];
};

export function ProjectSparkline({
  bounds,
  tone = "blue",
  values,
}: Readonly<ProjectSparklineProps>) {
  const gradId = useId();
  const finiteValues = values.filter(Number.isFinite);
  if (finiteValues.length < 2) return null;

  const width = 120;
  const height = 28;
  const padX = 2.5;
  const padY = 3.5;
  const [min, max] = resolveSparklineDomain(finiteValues, { bounds });
  const span = max - min;

  const points = finiteValues.map((v, idx) => ({
    x: padX + (idx / (finiteValues.length - 1)) * (width - padX * 2),
    y: padY + (1 - (v - min) / span) * (height - padY * 2),
  }));

  const linePath = points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"} ${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const areaPath = `${linePath} L ${last.x.toFixed(1)},${height} L ${first.x.toFixed(1)},${height} Z`;
  const stroke = TONE_COLOR[tone];

  return (
    <div aria-hidden className="relative h-7">
      <svg
        className="block h-full w-full overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${width} ${height}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        aria-hidden
        className="absolute size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          backgroundColor: stroke,
          left: `${(last.x / width) * 100}%`,
          top: `${last.y.toFixed(1)}px`,
        }}
      />
    </div>
  );
}
