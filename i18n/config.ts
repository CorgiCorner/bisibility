export const localeValues = [
  "en",
  "bg",
  "cs",
  "da",
  "de",
  "el",
  "es-ES",
  "et",
  "fi",
  "fr",
  "hi",
  "hr",
  "hu",
  "id",
  "it",
  "ja",
  "ko",
  "lt",
  "lv",
  "nb",
  "nl",
  "pl",
  "pt-BR",
  "pt-PT",
  "ro",
  "sk",
  "sl",
  "sv",
  "th",
  "tr",
  "uk",
  "vi",
] as const;
export type AppLocale = (typeof localeValues)[number];

/** Native language names are display data, never a locale activation switch. */
export const localeAutonyms: Record<AppLocale, string> = {
  en: "English",
  bg: "Български",
  cs: "Čeština",
  da: "Dansk",
  de: "Deutsch",
  el: "Ελληνικά",
  "es-ES": "Español (España)",
  et: "Eesti",
  fi: "Suomi",
  fr: "Français",
  hi: "हिन्दी",
  hr: "Hrvatski",
  hu: "Magyar",
  id: "Bahasa Indonesia",
  it: "Italiano",
  ja: "日本語",
  ko: "한국어",
  lt: "Lietuvių",
  lv: "Latviešu",
  nb: "Norsk bokmål",
  nl: "Nederlands",
  pl: "Polski",
  "pt-BR": "Português (Brasil)",
  "pt-PT": "Português (Portugal)",
  ro: "Română",
  sk: "Slovenčina",
  sl: "Slovenščina",
  sv: "Svenska",
  th: "ไทย",
  tr: "Türkçe",
  uk: "Українська",
  vi: "Tiếng Việt",
};

// Activation requires a complete, parity-checked catalog for every listed locale.
// Keeping the supported set separate prevents a partial catalog from being
// selected at runtime, so a new language stays out of this list until it passes
// `npm run check:i18n-catalogs`.
export const activeLocaleValues = [
  "en",
  "bg",
  "cs",
  "da",
  "de",
  "el",
  "es-ES",
  "et",
  "fi",
  "fr",
  "hi",
  "hr",
  "hu",
  "id",
  "it",
  "ja",
  "ko",
  "lt",
  "lv",
  "nb",
  "nl",
  "pl",
  "pt-BR",
  "pt-PT",
  "ro",
  "sk",
  "sl",
  "sv",
  "th",
  "tr",
  "uk",
  "vi",
] as const;
export type ActiveLocale = (typeof activeLocaleValues)[number];

// Declared as its literal type: callers derive "every locale except the default"
// from it, which collapses to never when the annotation widens to ActiveLocale.
export const DEFAULT_LOCALE = "en" as const satisfies ActiveLocale;
export const UI_LOCALE_COOKIE = "bisibility_locale";

const intlLocales: Record<AppLocale, string> = {
  en: "en-US",
  bg: "bg-BG",
  cs: "cs-CZ",
  da: "da-DK",
  de: "de-DE",
  el: "el-GR",
  "es-ES": "es-ES",
  et: "et-EE",
  fi: "fi-FI",
  fr: "fr-FR",
  hi: "hi-IN",
  hr: "hr-HR",
  hu: "hu-HU",
  id: "id-ID",
  it: "it-IT",
  ja: "ja-JP",
  ko: "ko-KR",
  lt: "lt-LT",
  lv: "lv-LV",
  nb: "nb-NO",
  nl: "nl-NL",
  pl: "pl-PL",
  "pt-BR": "pt-BR",
  "pt-PT": "pt-PT",
  ro: "ro-RO",
  sk: "sk-SK",
  sl: "sl-SI",
  sv: "sv-SE",
  th: "th-TH",
  tr: "tr-TR",
  uk: "uk-UA",
  vi: "vi-VN",
};

export type LocaleResolutionSource = "cookie" | "default" | "header" | "pending" | "persisted";

export type LocaleResolution = {
  configuredLocale: AppLocale | null;
  locale: ActiveLocale;
  source: LocaleResolutionSource;
};

function inList<T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

export function parseLocale(value: unknown): AppLocale | undefined {
  return inList(localeValues, value) ? value : undefined;
}

export function parseActiveLocale(value: unknown): ActiveLocale | undefined {
  return inList(activeLocaleValues, value) ? value : undefined;
}

export function assertActiveLocale(value: unknown): ActiveLocale {
  const locale = parseActiveLocale(value);
  if (!locale) throw new Error("Unsupported UI locale.");
  return locale;
}

/**
 * Marketing URLs carry a lowercase, language-only segment. The locale code stays internal:
 * catalogs, the cookie and Intl formatting keep `es-ES` while its pages live under `/es`.
 */
const localeUrlSegments: Record<AppLocale, string> = {
  en: "en",
  bg: "bg",
  cs: "cs",
  da: "da",
  de: "de",
  el: "el",
  "es-ES": "es",
  et: "et",
  fi: "fi",
  fr: "fr",
  hi: "hi",
  hr: "hr",
  hu: "hu",
  id: "id",
  it: "it",
  ja: "ja",
  ko: "ko",
  lt: "lt",
  lv: "lv",
  nb: "nb",
  nl: "nl",
  pl: "pl",
  "pt-BR": "pt-br",
  "pt-PT": "pt-pt",
  ro: "ro",
  sk: "sk",
  sl: "sl",
  sv: "sv",
  th: "th",
  tr: "tr",
  uk: "uk",
  vi: "vi",
};

export function localeUrlSegment(locale: AppLocale): string {
  return localeUrlSegments[locale];
}

const localeByUrlSegment = new Map<string, ActiveLocale>(
  activeLocaleValues.map((locale) => [localeUrlSegments[locale], locale]),
);

/** Only the canonical segment resolves; any other spelling is redirected to it before routing. */
export function parseLocaleUrlSegment(value: unknown): ActiveLocale | undefined {
  return typeof value === "string" ? localeByUrlSegment.get(value) : undefined;
}

// One spelling per prefixed URL. Every case variant of an active segment, and of the locale code
// it stands for, names the same pages, so the duplicates redirect instead of competing for rank.
const canonicalSegmentByAlias = new Map<string, string>(
  activeLocaleValues
    .filter((locale) => locale !== DEFAULT_LOCALE)
    .flatMap((locale): [string, string][] => {
      const segment = localeUrlSegments[locale];
      return [
        [segment, segment],
        [locale.toLowerCase(), segment],
      ];
    }),
);

/** The canonical segment behind a spelling of an active prefix, or undefined when it names none. */
export function canonicalLocaleUrlSegment(value: string): string | undefined {
  return canonicalSegmentByAlias.get(value.toLowerCase());
}

export function intlLocale(locale: AppLocale): string {
  return intlLocales[locale];
}

/** The document language keeps the configured BCP 47 language tag, not its formatting alias. */
export function htmlLanguage(locale: AppLocale): AppLocale {
  return locale;
}

const localeByLowercaseTag = new Map<string, AppLocale>(
  localeValues.map((locale) => [locale.toLowerCase(), locale]),
);

// A bare language picks the variant most readers of it expect: Spanish from Spain, Brazilian
// Portuguese, and Norwegian Bokmal for every Norwegian tag.
const localeByLanguage: Record<string, AppLocale> = {
  es: "es-ES",
  pt: "pt-BR",
  no: "nb",
  nn: "nb",
};

function localeFromLanguageRange(value: string): AppLocale | undefined {
  const tag = value.trim().toLowerCase();
  const exact = localeByLowercaseTag.get(tag);
  if (exact) return exact;
  const language = tag.split("-", 1)[0];
  if (tag === "pt-pt" || tag.startsWith("pt-pt-")) return "pt-PT";
  return localeByLanguage[language] ?? localeByLowercaseTag.get(language);
}

function acceptedLocale(header: string | null | undefined): AppLocale | undefined {
  if (!header) return undefined;

  const candidates = header
    .split(",")
    .map((entry, index) => {
      const [languageRange = "", ...parameters] = entry.trim().split(";");
      const qualityParameter = parameters.find((parameter) => parameter.trim().startsWith("q="));
      const qualityValue = qualityParameter?.trim().slice(2);
      const quality = qualityValue === undefined ? 1 : Number(qualityValue);
      return {
        index,
        locale: localeFromLanguageRange(languageRange),
        quality: Number.isFinite(quality) && quality >= 0 && quality <= 1 ? quality : 0,
      };
    })
    .filter(
      (candidate): candidate is { index: number; locale: AppLocale; quality: number } =>
        Boolean(candidate.locale) && candidate.quality > 0,
    )
    .sort((left, right) => right.quality - left.quality || left.index - right.index);

  return candidates[0]?.locale;
}

function effectiveLocale(locale: AppLocale, source: LocaleResolutionSource): LocaleResolution {
  const active = parseActiveLocale(locale);
  if (active) return { configuredLocale: locale, locale: active, source };

  return { configuredLocale: locale, locale: DEFAULT_LOCALE, source: "pending" };
}

/**
 * Resolves one request without retaining state between callers. A persisted
 * locale becomes authoritative only after a deliberate selection was saved.
 */
export function resolveViewerLocale(input: {
  acceptLanguage?: string | null;
  cookieLocale?: unknown;
  persistedLocale?: unknown;
  persistedLocaleSelectedAt?: Date | null;
}): LocaleResolution {
  const persisted = parseLocale(input.persistedLocale);
  if (persisted && input.persistedLocaleSelectedAt) {
    return effectiveLocale(persisted, "persisted");
  }

  const cookie = parseLocale(input.cookieLocale);
  if (cookie) return effectiveLocale(cookie, "cookie");

  const header = acceptedLocale(input.acceptLanguage);
  if (header) return effectiveLocale(header, "header");

  return { configuredLocale: null, locale: DEFAULT_LOCALE, source: "default" };
}
