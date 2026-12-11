import { describe, expect, it } from "vitest";
import { formatMoneyCents, formatUsdCents } from "./money";

describe("formatMoneyCents / formatUsdCents", () => {
  it("formats USD amounts with leading $ and two decimals including .00", () => {
    expect(formatMoneyCents(0)).toBe("$0.00");
    expect(formatMoneyCents(9)).toBe("$0.09");
    expect(formatMoneyCents(999)).toBe("$9.99");
    expect(formatMoneyCents(1240)).toBe("$12.40");
    expect(formatMoneyCents(5000)).toBe("$50.00");
    expect(formatMoneyCents(9999)).toBe("$99.99");
  });

  it("keeps two decimals for amounts of $100 and above", () => {
    expect(formatMoneyCents(10000)).toBe("$100.00");
    expect(formatMoneyCents(10680)).toBe("$106.80");
    expect(formatMoneyCents(59990)).toBe("$599.90");
    expect(formatMoneyCents(1000000)).toBe("$10,000.00");
    expect(formatUsdCents(123456789)).toBe("$1,234,567.89");
  });

  it("preserves the negative sign before the dollar symbol", () => {
    expect(formatMoneyCents(-1240)).toBe("-$12.40");
    expect(formatMoneyCents(-10000)).toBe("-$100.00");
  });
});
