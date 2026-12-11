import {
  type AppLocale,
  activeLocaleValues,
  DEFAULT_LOCALE,
  parseLocale,
  UI_LOCALE_COOKIE,
} from "@/i18n/config";
import emergencyBgMessages from "@/messages/emergency/bg.json";
import emergencyCsMessages from "@/messages/emergency/cs.json";
import emergencyDaMessages from "@/messages/emergency/da.json";
import emergencyDeMessages from "@/messages/emergency/de.json";
import emergencyElMessages from "@/messages/emergency/el.json";
import emergencyEnMessages from "@/messages/emergency/en.json";
import emergencyEsEsMessages from "@/messages/emergency/es-ES.json";
import emergencyEtMessages from "@/messages/emergency/et.json";
import emergencyFiMessages from "@/messages/emergency/fi.json";
import emergencyFrMessages from "@/messages/emergency/fr.json";
import emergencyHiMessages from "@/messages/emergency/hi.json";
import emergencyHrMessages from "@/messages/emergency/hr.json";
import emergencyHuMessages from "@/messages/emergency/hu.json";
import emergencyIdMessages from "@/messages/emergency/id.json";
import emergencyItMessages from "@/messages/emergency/it.json";
import emergencyJaMessages from "@/messages/emergency/ja.json";
import emergencyKoMessages from "@/messages/emergency/ko.json";
import emergencyLtMessages from "@/messages/emergency/lt.json";
import emergencyLvMessages from "@/messages/emergency/lv.json";
import emergencyNbMessages from "@/messages/emergency/nb.json";
import emergencyNlMessages from "@/messages/emergency/nl.json";
import emergencyPlMessages from "@/messages/emergency/pl.json";
import emergencyPtBrMessages from "@/messages/emergency/pt-BR.json";
import emergencyPtPtMessages from "@/messages/emergency/pt-PT.json";
import emergencyRoMessages from "@/messages/emergency/ro.json";
import emergencySkMessages from "@/messages/emergency/sk.json";
import emergencySlMessages from "@/messages/emergency/sl.json";
import emergencySvMessages from "@/messages/emergency/sv.json";
import emergencyThMessages from "@/messages/emergency/th.json";
import emergencyTrMessages from "@/messages/emergency/tr.json";
import emergencyUkMessages from "@/messages/emergency/uk.json";
import emergencyViMessages from "@/messages/emergency/vi.json";
import type { AbstractIntlMessages } from "next-intl";

export type EmergencyCatalogs = Partial<Record<AppLocale, AbstractIntlMessages>>;

/**
 * Global error replaces the document root, so it ships only this small catalog,
 * statically: one compact file per active locale, never a feature catalog. A locale
 * without an entry here renders in English instead of loading anything at crash time.
 */
export const emergencyCatalogs: EmergencyCatalogs = {
  en: emergencyEnMessages,
  bg: emergencyBgMessages,
  cs: emergencyCsMessages,
  da: emergencyDaMessages,
  de: emergencyDeMessages,
  el: emergencyElMessages,
  "es-ES": emergencyEsEsMessages,
  et: emergencyEtMessages,
  fi: emergencyFiMessages,
  fr: emergencyFrMessages,
  hi: emergencyHiMessages,
  hr: emergencyHrMessages,
  hu: emergencyHuMessages,
  id: emergencyIdMessages,
  it: emergencyItMessages,
  ja: emergencyJaMessages,
  ko: emergencyKoMessages,
  lt: emergencyLtMessages,
  lv: emergencyLvMessages,
  nb: emergencyNbMessages,
  nl: emergencyNlMessages,
  pl: emergencyPlMessages,
  "pt-BR": emergencyPtBrMessages,
  "pt-PT": emergencyPtPtMessages,
  ro: emergencyRoMessages,
  sk: emergencySkMessages,
  sl: emergencySlMessages,
  sv: emergencySvMessages,
  th: emergencyThMessages,
  tr: emergencyTrMessages,
  uk: emergencyUkMessages,
  vi: emergencyViMessages,
};

export function localeFromEmergencyCookie(cookieHeader: string | undefined): AppLocale | undefined {
  const value = cookieHeader
    ?.split(";")
    .map((part) => part.trim().split("=", 2))
    .find(([name]) => name === UI_LOCALE_COOKIE)?.[1];

  if (!value) return undefined;
  try {
    return parseLocale(decodeURIComponent(value));
  } catch {
    return undefined;
  }
}

/**
 * Uses an explicit selection first, then the host-only locale cookie. A locale is
 * only usable once both the application and this emergency catalog activate it, so a
 * locale whose emergency catalog is missing keeps rendering the English baseline.
 */
export function resolveEmergencyLocale({
  activeLocales = activeLocaleValues,
  catalogs = emergencyCatalogs,
  cookieLocale,
  explicitLocale,
}: {
  activeLocales?: readonly AppLocale[];
  catalogs?: EmergencyCatalogs;
  cookieLocale?: unknown;
  explicitLocale?: unknown;
}): AppLocale {
  for (const candidate of [parseLocale(explicitLocale), parseLocale(cookieLocale)]) {
    if (candidate && activeLocales.includes(candidate) && catalogs[candidate]) return candidate;
  }

  return DEFAULT_LOCALE;
}
