import { localeValues } from "@/i18n/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defaultSeoMixCurrency,
  SEO_MIX_CURRENCY_CODES,
  seoMixCurrencyLabel,
  seoMixDate,
  seoMixMoney,
} from "./seo-mix-format";

describe("estimate display precision and unavailable values", () => {
  it("keeps sub-cent detail without rounding monthly access incorrectly", () => {
    expect(seoMixMoney("0.0001", "en", true)).toBe("$0.000001");
    expect(seoMixMoney("250.0000", "en")).toBe("$2.50");
    expect(seoMixMoney("100", "pl")).toContain("1,00");
    expect(seoMixMoney("100", "es-ES")).toContain("1,00");
  });
  it.each([null, NaN, Infinity, -1, "invalid", ""])(
    "does not display a fabricated amount for %s",
    (value) => {
      expect(seoMixMoney(value, "en")).toBeNull();
    },
  );
  it("does not throw on missing provenance and uses UTC dates", () => {
    expect(seoMixDate("", "en")).toBeNull();
    expect(seoMixDate("invalid", "ja")).toBeNull();
    expect(seoMixDate("2026-02-31", "en")).toBeNull();
    expect(seoMixDate("2026-11-06T23:30:00Z", "en")).toBe("Nov 6, 2026");
  });
});

describe("currency defaults and approximate conversion", () => {
  it("maps every supported locale to a valid display currency", () => {
    for (const locale of localeValues) {
      expect(SEO_MIX_CURRENCY_CODES).toContain(defaultSeoMixCurrency(locale));
    }
    expect(defaultSeoMixCurrency("en")).toBe("USD");
    expect(defaultSeoMixCurrency("pl")).toBe("PLN");
    expect(defaultSeoMixCurrency("de")).toBe("EUR");
    expect(defaultSeoMixCurrency("ja")).toBe("JPY");
    expect(defaultSeoMixCurrency("pt-BR")).toBe("BRL");
  });

  it("converts USD cents to target display currencies and omits decimals for zero-decimal currencies", () => {
    const pln = seoMixMoney("100", "pl", false, "PLN");
    expect(pln).toContain("4,00");
    expect(pln).toMatch(/zł/);

    const jpy = seoMixMoney("100", "ja", false, "JPY");
    expect(jpy).toContain("155");
    expect(jpy).not.toContain(".");

    expect(seoMixCurrencyLabel("PLN", "pl")).toContain("PLN");
  });
});

describe("same amount text on the server and in the browser", () => {
  afterEach(() => vi.unstubAllGlobals());

  // Node 22 (CLDR 48) prints the hryvnia sign for uk-UA, Chrome 158 prints the abbreviation.
  class BrowserNumberFormat extends Intl.NumberFormat {
    formatToParts(value: number) {
      return super
        .formatToParts(value)
        .map((part) => (part.value === "\u20b4" ? { ...part, value: "грн" } : part));
    }
    format(value: number) {
      return this.formatToParts(value)
        .map((part) => part.value)
        .join("");
    }
  }

  it("keeps Ukrainian hryvnia amounts independent of the engine's locale data", () => {
    const expected = "766,57\u00a0\u20b4";
    expect(seoMixMoney("1847.16", "uk", false, "UAH")).toBe(expected);

    vi.stubGlobal("Intl", Object.create(Intl, { NumberFormat: { value: BrowserNumberFormat } }));
    expect(
      new Intl.NumberFormat("uk-UA", { style: "currency", currency: "UAH" }).format(766.57),
    ).toBe("766,57\u00a0грн");
    expect(seoMixMoney("1847.16", "uk", false, "UAH")).toBe(expected);
    expect(seoMixMoney("1847.16", "uk", true, "UAH")).toBe("766,5714\u00a0\u20b4");
  });
});
