import type { AppLocale } from "@/i18n/config";
import { intlLocale } from "@/i18n/config";

export const SEO_MIX_CURRENCY_CODES = [
  "USD",
  "EUR",
  "GBP",
  "AUD",
  "BRL",
  "CAD",
  "CHF",
  "CZK",
  "DKK",
  "HUF",
  "IDR",
  "INR",
  "JPY",
  "KRW",
  "NOK",
  "PLN",
  "RON",
  "SEK",
  "THB",
  "TRY",
  "UAH",
  "VND",
] as const;

export type SeoMixCurrency = (typeof SEO_MIX_CURRENCY_CODES)[number];

/** Approximate reference FX multipliers from USD used for display-only conversion. */
export const SEO_MIX_USD_RATES: Readonly<Record<SeoMixCurrency, number>> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  AUD: 1.54,
  BRL: 5.8,
  CAD: 1.4,
  CHF: 0.88,
  CZK: 23.5,
  DKK: 6.86,
  HUF: 380,
  IDR: 15900,
  INR: 85,
  JPY: 155,
  KRW: 1400,
  NOK: 11,
  PLN: 4,
  RON: 4.58,
  SEK: 10.8,
  THB: 34.5,
  TRY: 35,
  UAH: 41.5,
  VND: 25400,
};

const ZERO_DECIMAL_CURRENCIES = new Set<SeoMixCurrency>(["HUF", "IDR", "JPY", "KRW", "VND"]);

const LOCALE_DEFAULT_CURRENCY: Readonly<Record<AppLocale, SeoMixCurrency>> = {
  en: "USD",
  pl: "PLN",
  bg: "EUR",
  cs: "CZK",
  da: "DKK",
  de: "EUR",
  el: "EUR",
  "es-ES": "EUR",
  et: "EUR",
  fi: "EUR",
  fr: "EUR",
  hi: "INR",
  hr: "EUR",
  hu: "HUF",
  id: "IDR",
  it: "EUR",
  ja: "JPY",
  ko: "KRW",
  lt: "EUR",
  lv: "EUR",
  nb: "NOK",
  nl: "EUR",
  "pt-BR": "BRL",
  "pt-PT": "EUR",
  ro: "RON",
  sk: "EUR",
  sl: "EUR",
  sv: "SEK",
  th: "THB",
  tr: "TRY",
  uk: "UAH",
  vi: "VND",
};

/**
 * Currency symbols that ICU releases disagree on: for uk-UA hryvnia Node 22 prints "₴" and
 * Chrome 158 prints "грн". A pinned symbol keeps server and client text equal for hydration.
 */
const PINNED_CURRENCY_SYMBOLS: Partial<Record<AppLocale, Partial<Record<SeoMixCurrency, string>>>> =
  { uk: { UAH: "₴" } };

/** Returns the default display currency matching the active document locale. */
export function defaultSeoMixCurrency(locale: AppLocale): SeoMixCurrency {
  return LOCALE_DEFAULT_CURRENCY[locale] ?? "USD";
}

/** Formats a display currency option label with localized currency name. */
export function seoMixCurrencyLabel(currency: SeoMixCurrency, locale: AppLocale): string {
  try {
    const names = new Intl.DisplayNames([intlLocale(locale)], { type: "currency" });
    const name = names.of(currency);
    if (name && name !== currency) return `${currency} · ${name}`;
  } catch {
    /* Fall back to bare ISO code when Intl.DisplayNames is unavailable. */
  }
  return currency;
}

export function seoMixText(text: string, values: Record<string, string | number>) {
  return text.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    String(values[key] ?? placeholder),
  );
}
export function seoMixMoney(
  cents: string | number | null,
  locale: AppLocale,
  precise = false,
  currency: SeoMixCurrency = "USD",
) {
  if (cents === null) return null;
  if (typeof cents === "string" && !/^\d+(\.\d+)?$/.test(cents)) return null;
  if (!Number.isFinite(Number(cents)) || Number(cents) < 0) return null;
  const zeroDecimal = !precise && ZERO_DECIMAL_CURRENCIES.has(currency);
  const amount = (Number(cents) / 100) * (SEO_MIX_USD_RATES[currency] ?? 1);
  const formatter = new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    minimumFractionDigits: zeroDecimal ? 0 : 2,
    maximumFractionDigits: precise ? 6 : zeroDecimal ? 0 : 2,
  });
  const symbol = PINNED_CURRENCY_SYMBOLS[locale]?.[currency];
  if (!symbol) return formatter.format(amount);
  return formatter
    .formatToParts(amount)
    .map((part) => (part.type === "currency" ? symbol : part.value))
    .join("");
}
export function seoMixDate(value: string, locale: AppLocale) {
  if (!Number.isFinite(Date.parse(value))) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0, 10) !== value)
    return null;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));
}
