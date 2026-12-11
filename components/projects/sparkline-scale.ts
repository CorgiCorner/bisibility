export const SPARKLINE_MIN_SPAN_RATIO = 0.1;
export const SPARKLINE_FALLBACK_SPAN = 1;

// Small moves get a 10% window based on the bounds or largest magnitude.
// Shift that window against the bounds (or zero for non-negative data).
export function resolveSparklineDomain(
  values: readonly number[],
  { bounds }: { bounds?: readonly [number, number] } = {},
): [number, number] {
  let dataMin = Infinity;
  let dataMax = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    dataMin = Math.min(dataMin, value);
    dataMax = Math.max(dataMax, value);
  }
  if (dataMin === Infinity) return [0, SPARKLINE_FALLBACK_SPAN];

  const referenceSpan = bounds ? bounds[1] - bounds[0] : Math.max(-dataMin, dataMax);
  const minimumSpan = referenceSpan * SPARKLINE_MIN_SPAN_RATIO || SPARKLINE_FALLBACK_SPAN;
  const dataSpan = dataMax - dataMin;
  if (dataSpan >= minimumSpan) return [dataMin, dataMax];

  const domainMin = dataMin + (dataSpan - minimumSpan) / 2;
  const domainMax = domainMin + minimumSpan;
  const lowerBound = bounds?.[0] ?? (dataMin >= 0 ? 0 : -Infinity);
  const upperBound = bounds?.[1] ?? Infinity;
  if (domainMin < lowerBound) return [lowerBound, lowerBound + minimumSpan];
  if (domainMax > upperBound) return [upperBound - minimumSpan, upperBound];
  return [domainMin, domainMax];
}
