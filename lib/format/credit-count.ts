const SCALE = 1_000n;

/** A ledger minor unit (0.0001 cent) is one thousandth of a displayed credit. */
export function centsToCreditMillis(cents: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d{1,4})0*)?$/.exec(cents);
  if (!match) throw new SyntaxError("Expected exact cents with up to four decimal places");
  const [, sign, whole, fraction = ""] = match;
  return BigInt(`${sign}${whole}${fraction.padEnd(4, "0")}`);
}

function decimal(units: bigint, scale: bigint, digits: number): string {
  const magnitude = units < 0n ? -units : units;
  return `${units < 0n ? "-" : ""}${magnitude / scale}.${String(magnitude % scale).padStart(digits, "0")}`;
}

export function creditMillisToCents(units: bigint): string {
  return decimal(units, 10_000n, 4);
}

const messages = {
  en: {
    units: { one: "credit", other: "credits" },
    about: "about {amount}",
    below: "less than {amount}",
    debtBelow: "debt of less than {amount}",
  },
  pl: {
    units: { one: "kredyt", few: "kredyty", many: "kredytów", other: "kredytu" },
    about: "około {amount}",
    below: "mniej niż {amount}",
    debtBelow: "dług poniżej {number} kredytu",
  },
  "es-ES": {
    units: { one: "crédito", other: "créditos" },
    about: "aprox. {amount}",
    below: "menos de {amount}",
    debtBelow: "deuda inferior a {amount}",
  },
  ja: {
    units: { other: "クレジット" },
    about: "約{amount}",
    below: "{amount}未満",
    debtBelow: "{amount}未満の未払い残高",
  },
} satisfies Record<
  string,
  {
    units: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
    about: string;
    below: string;
    debtBelow: string;
  }
>;

function copy(locale: string): (typeof messages)[keyof typeof messages] {
  const language = new Intl.Locale(locale).language;
  switch (language) {
    case "pl":
      return messages.pl;
    case "es":
      return messages["es-ES"];
    case "ja":
      return messages.ja;
    default:
      return messages.en;
  }
}

function creditWord(count: number, locale: string, approximate: boolean): string {
  if (approximate && new Intl.Locale(locale).language === "pl") {
    return count === 1 ? "kredytu" : "kredytów";
  }
  const units: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string } =
    copy(locale).units;
  return units[new Intl.PluralRules(locale).select(count)] ?? units.other;
}

function withUnit(text: string, count: number, locale: string, approximate = false): string {
  const unit = creditWord(count, locale, approximate);
  return new Intl.Locale(locale).language === "ja" ? `${text}${unit}` : `${text} ${unit}`;
}

function roundedPrice(magnitude: bigint): bigint {
  const rounded = (magnitude + SCALE / 2n) / SCALE;
  return rounded === 0n && magnitude !== 0n ? 1n : rounded;
}

/** `forecast` keeps the approximate wording on an estimate even when it is a whole count. */
export function formatCreditPrice(
  units: bigint,
  locale = "en",
  includeUnit = true,
  forecast = false,
): string {
  const magnitude = units < 0n ? -units : units;
  const rounded = roundedPrice(magnitude);
  const shown = units < 0n ? -rounded : rounded;
  const number = new Intl.NumberFormat(locale).format(shown);
  const approximate = rounded * SCALE !== magnitude || (forecast && magnitude !== 0n);
  const amount = includeUnit ? withUnit(number, pluralCount(rounded), locale, approximate) : number;
  return approximate ? copy(locale).about.replace("{amount}", amount) : amount;
}

function pluralCount(whole: bigint): number {
  const magnitude = whole < 0n ? -whole : whole;
  return Number(magnitude < 1_000_000n ? magnitude : 1_000_000n + (magnitude % 1_000_000n));
}

export function creditPriceUnit(units: bigint, locale: string): string {
  const magnitude = units < 0n ? -units : units;
  const rounded = roundedPrice(magnitude);
  return creditWord(pluralCount(rounded), locale, rounded * SCALE !== magnitude);
}

type BalanceReading = { shown: bigint; template: string | null; approximate: boolean };

/** Balances and headroom round toward what can actually be spent; sub-credit amounts say so. */
function balanceReading(units: bigint, locale: string): BalanceReading {
  const magnitude = units < 0n ? -units : units;
  const whole = magnitude / SCALE;
  if (whole === 0n && magnitude !== 0n) {
    const labels = copy(locale);
    return {
      shown: 1n,
      template: units < 0n ? labels.debtBelow : labels.below,
      approximate: false,
    };
  }
  const shown = units < 0n ? -(magnitude + SCALE - 1n) / SCALE : whole;
  return { shown, template: null, approximate: whole * SCALE !== magnitude };
}

export function formatCreditBalance(units: bigint, locale = "en", includeUnit = true): string {
  const { shown, template, approximate } = balanceReading(units, locale);
  const number = new Intl.NumberFormat(locale).format(shown);
  const count = pluralCount(shown);
  const amount = includeUnit ? withUnit(number, count, locale, approximate) : number;
  if (template !== null) return template.replace("{amount}", amount).replace("{number}", number);
  return approximate ? copy(locale).about.replace("{amount}", amount) : amount;
}

/** The unit word that follows `formatCreditBalance(units, locale, false)`. */
export function creditBalanceUnit(units: bigint, locale: string): string {
  const { shown, approximate } = balanceReading(units, locale);
  return creditWord(pluralCount(shown), locale, approximate);
}

/** Exact count; without a unit it is ungrouped for input fields unless `grouped` is set. */
export function formatExactCredits(
  units: bigint,
  locale = "en",
  includeUnit = true,
  grouped = includeUnit,
): string {
  const format = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 3,
    useGrouping: grouped,
  }).format as unknown as (text: string) => string;
  const text = format(decimal(units, SCALE, 3));
  const count = pluralCount(units / SCALE) + Number((units < 0n ? -units : units) % SCALE) / 1000;
  return includeUnit ? withUnit(text, count, locale) : text;
}

/** Accept an ungrouped amount with the locale's decimal separator. */
export function parseCreditCount(text: string, locale = "en"): bigint {
  const separator =
    new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === "decimal")
      ?.value ?? ".";
  const [whole, fraction, extra] = text.trim().split(separator);
  if (
    !/^\d+$/.test(whole) ||
    (fraction !== undefined && !/^\d{1,3}$/.test(fraction)) ||
    extra !== undefined
  ) {
    throw new SyntaxError("Expected an ungrouped credit count with up to three decimal places");
  }
  return BigInt(`${whole}${(fraction ?? "").padEnd(3, "0")}`);
}

/** Check the decimal precision of cents crossing the numeric app action boundary. */
export function isExactCreditCapCents(cents: number): boolean {
  return /^\d+(?:\.\d{1,4})?$/.test(String(cents));
}
