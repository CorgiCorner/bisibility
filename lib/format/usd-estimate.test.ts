import { describe, expect, it } from "vitest";
import { formatUsdEstimate } from "./money";

describe("USD estimate", () => {
  it("shows a fraction of a cent instead of a free price", () => {
    expect(formatUsdEstimate(0.118356, "en")).toBe("$0.0012");
    expect(formatUsdEstimate(1.68, "en")).toBe("$0.0168");
  });
  it("keeps two decimals for whole cents and larger amounts", () => {
    expect(formatUsdEstimate(0, "en")).toBe("$0.00");
    expect(formatUsdEstimate(60, "en")).toBe("$0.60");
    expect(formatUsdEstimate(1234.56, "en")).toBe("$12.35");
  });
});
