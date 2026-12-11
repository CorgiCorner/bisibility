import { describe, expect, it } from "vitest";
import { resolveSparklineDomain } from "./sparkline-scale";

describe("resolveSparklineDomain", () => {
  it("maps a one-point Domain Rating drop to a tenth of the plot height", () => {
    const values = [...Array<number>(28).fill(19), 18];
    const [min, max] = resolveSparklineDomain(values, { bounds: [0, 100] });
    const span = max - min;

    expect(span).toBe(10);
    expect(min).toBeLessThanOrEqual(18);
    expect(max).toBeGreaterThanOrEqual(19);
    expect((19 - 18) / span).toBe(0.1);
  });

  it("uses the full plot height when the data already spans the minimum", () => {
    expect(resolveSparklineDomain([19, 39], { bounds: [0, 100] })).toEqual([19, 39]);
    expect(resolveSparklineDomain([100, 150])).toEqual([100, 150]);
  });

  it("places a zero series on the baseline", () => {
    expect(resolveSparklineDomain([0, 0])).toEqual([0, 1]);
  });

  it("centres a flat non-zero series in its minimum span", () => {
    expect(resolveSparklineDomain([20, 20])).toEqual([19, 21]);
  });

  it("shifts the full window inside either bound", () => {
    expect(resolveSparklineDomain([1, 2], { bounds: [0, 100] })).toEqual([0, 10]);
    expect(resolveSparklineDomain([98, 99], { bounds: [0, 100] })).toEqual([90, 100]);
  });

  it("keeps non-negative unbounded data above zero", () => {
    expect(resolveSparklineDomain([0, 0.2])).toEqual([0, 0.2]);
  });

  it("uses absolute values to scale negative series", () => {
    expect(resolveSparklineDomain([-30, -29])).toEqual([-31, -28]);
  });

  it("ignores non-finite values and supplies a fallback without data", () => {
    expect(resolveSparklineDomain([Number.NaN, Number.POSITIVE_INFINITY, 20])).toEqual([19, 21]);
    expect(resolveSparklineDomain([Number.NEGATIVE_INFINITY, Number.NaN])).toEqual([0, 1]);
  });
});
