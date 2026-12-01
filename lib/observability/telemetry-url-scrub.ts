import type { Breadcrumb } from "@sentry/nextjs";

// Client error reports and traces keep only the location a person can share. A URL fragment
// never reaches the server, so pages may carry one-time secrets in it; query values shaped like
// a token are treated the same way. Every event, span and breadcrumb the browser SDK records is
// walked as a whole before it leaves, so a URL is scrubbed wherever it sits: in a nested context,
// an exception value, a console argument or a stack frame path.

export const FILTERED_URL_VALUE = "[Filtered]";

// Every string is read once, left to right, with plain character tests: no regular expression
// runs here, so the work stays linear in the length of the string, however it is shaped.

const HASH = 0x23;
const QUESTION = 0x3f;
const AMPERSAND = 0x26;
const EQUALS = 0x3d;
const PERCENT = 0x25;

/** A token run must be at least this long to be treated as a secret. */
const MIN_TOKEN_LENGTH = 32;

/**
 * A character that ends a URL embedded in text: whitespace, a quote, a backtick, a bracket or a
 * character a URL must escape.
 */
function isTerminator(code: number): boolean {
  switch (code) {
    case 0x22: // "
    case 0x27: // '
    case 0x60: // backtick
    case 0x3c: // <
    case 0x3e: // >
    case 0x28: // (
    case 0x29: // )
    case 0x5b: // [
    case 0x5d: // ]
    case 0x7b: // {
    case 0x7d: // }
    case 0x5c: // backslash
    case 0x7c: // |
    case 0x5e: // ^
      return true;
    default:
      return isWhitespace(code);
  }
}

/** The characters JavaScript treats as whitespace. */
function isWhitespace(code: number): boolean {
  if (code === 0x20 || (code >= 0x09 && code <= 0x0d)) return true;
  if (code < 0xa0) return false;
  return (
    code === 0xa0 ||
    code === 0x1680 ||
    (code >= 0x2000 && code <= 0x200a) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x202f ||
    code === 0x205f ||
    code === 0x3000 ||
    code === 0xfeff
  );
}

function isDigit(code: number) {
  return code >= 0x30 && code <= 0x39;
}

function isLower(code: number) {
  return code >= 0x61 && code <= 0x7a;
}

function isUpper(code: number) {
  return code >= 0x41 && code <= 0x5a;
}

/** A character of a long opaque value: base64url, standard base64, hex or similar. */
function isTokenChar(code: number) {
  return (
    isDigit(code) ||
    isLower(code) ||
    isUpper(code) ||
    code === 0x5f || // _
    code === 0x2d || // -
    code === 0x2e || // .
    code === 0x7e || // ~
    code === 0x2b || // +
    code === 0x2f // /
  );
}

function hexValue(code: number) {
  if (isDigit(code)) return code - 0x30;
  if (code >= 0x61 && code <= 0x66) return code - 0x57;
  if (code >= 0x41 && code <= 0x46) return code - 0x37;
  return -1;
}

/**
 * Reads the percent escape at `index` ("%2B", or the same escape encoded again, "%252B") and
 * returns the character code it stands for and where it ends, or undefined for a bare "%".
 */
function readEscape(text: string, index: number, end: number) {
  let digits = index + 1;
  if (digits + 2 > end) return undefined;
  if (hexValue(text.charCodeAt(digits)) < 0 || hexValue(text.charCodeAt(digits + 1)) < 0)
    return undefined;
  // "%25" followed by two more hex digits decodes to another escape; each layer is consumed once.
  while (
    digits + 3 < end &&
    text.charCodeAt(digits) === 0x32 &&
    text.charCodeAt(digits + 1) === 0x35 &&
    hexValue(text.charCodeAt(digits + 2)) >= 0 &&
    hexValue(text.charCodeAt(digits + 3)) >= 0
  )
    digits += 2;
  const code = hexValue(text.charCodeAt(digits)) * 16 + hexValue(text.charCodeAt(digits + 1));
  return { code, next: digits + 2 };
}

/**
 * Whether `text[start, end)` holds a token-shaped run: at least 32 token characters in a row,
 * percent escapes read as the character they stand for, that carry a digit or mix cases. A long
 * lowercase slug or word is ordinary input; random tokens mix cases or carry digits. A value is
 * filtered when any run in it is token-shaped, so a token after a prefix ("b=...", "x:...") or
 * inside an encoded nested URL is filtered as well.
 */
function hasTokenRun(text: string, start: number, end: number): boolean {
  let length = 0;
  let digit = false;
  let lower = false;
  let upper = false;
  let index = start;
  while (index <= end) {
    let code = -1;
    let next = index + 1;
    if (index < end) {
      code = text.charCodeAt(index);
      if (code === PERCENT) {
        const escaped = readEscape(text, index, end);
        if (escaped) {
          code = escaped.code;
          next = escaped.next;
        }
      }
    }
    if (code >= 0 && isTokenChar(code)) {
      length += 1;
      digit ||= isDigit(code);
      lower ||= isLower(code);
      upper ||= isUpper(code);
    } else {
      if (length >= MIN_TOKEN_LENGTH && (digit || (lower && upper))) return true;
      length = 0;
      digit = false;
      lower = false;
      upper = false;
    }
    index = next;
  }
  return false;
}

/** Whether a whole value, such as one query parameter value, carries a token. */
function carriesToken(value: string) {
  return hasTokenRun(value, 0, value.length);
}

/**
 * Scrubs one string: every "#" with the characters after it up to the next terminator is dropped,
 * and every token-shaped value of a "name=value" pair that follows a "?" or "&" is replaced with
 * FILTERED_URL_VALUE. A "#" directly followed by a terminator or the end is kept. With
 * `startsWithPair`, the string itself opens with a pair, as a query string without its "?" does.
 */
function scrubScanned(value: string, startsWithPair: boolean): string {
  const length = value.length;
  if (!startsWithPair && value.indexOf("#") < 0 && value.indexOf("?") < 0 && value.indexOf("&") < 0)
    return value;
  const parts: string[] = [];
  let copied = 0;

  /** Reads one pair from `start` and returns where it ends. */
  const scanPair = (start: number) => {
    let index = start;
    let equals = -1;
    while (index < length) {
      const code = value.charCodeAt(index);
      if (isTerminator(code) || code === AMPERSAND || code === QUESTION || code === HASH) break;
      if (equals < 0 && code === EQUALS) equals = index;
      index += 1;
    }
    if (equals >= 0 && hasTokenRun(value, equals + 1, index)) {
      parts.push(value.slice(copied, equals + 1), FILTERED_URL_VALUE);
      copied = index;
    }
    return index;
  };

  let index = startsWithPair ? scanPair(0) : 0;
  while (index < length) {
    const code = value.charCodeAt(index);
    if (code === HASH) {
      let end = index + 1;
      while (end < length && !isTerminator(value.charCodeAt(end))) end += 1;
      if (end > index + 1) {
        parts.push(value.slice(copied, index));
        copied = end;
      }
      index = end;
    } else if (code === QUESTION || code === AMPERSAND) {
      index = scanPair(index + 1);
    } else {
      index += 1;
    }
  }
  if (copied === 0) return value;
  parts.push(value.slice(copied));
  return parts.join("");
}

/** A longer string keeps only its first part, scrubbed, followed by TRUNCATED_TEXT_MARKER. */
export const MAX_SCRUB_TEXT_LENGTH = 16 * 1024;
export const TRUNCATED_TEXT_MARKER = "[Truncated]";

/** A character a token or a percent-encoded query value can be made of. */
function isCutTokenChar(code: number) {
  return isTokenChar(code) || code === PERCENT || code === EQUALS;
}

function scrubCapped(value: string, startsWithPair: boolean): string {
  if (value.length <= MAX_SCRUB_TEXT_LENGTH) return scrubScanned(value, startsWithPair);
  let end = MAX_SCRUB_TEXT_LENGTH;
  if (isCutTokenChar(value.charCodeAt(end)))
    while (end > 0 && isCutTokenChar(value.charCodeAt(end - 1))) end -= 1;
  return `${scrubScanned(value.slice(0, end), startsWithPair)}${TRUNCATED_TEXT_MARKER}`;
}

/**
 * Scrubs every URL inside one string, wherever it sits: after a space, inside quotes or
 * brackets, after "=" or inside JSON-stringified text. Every "#" is dropped together with the
 * characters after it up to the next terminator (whitespace, a quote, a backtick or one of
 * < > ( ) [ ] { } \ | ^), whatever precedes it and whatever follows it; a "#" directly followed by
 * a terminator or the end is kept. After every "?" and "&", token-shaped "name=value" values are
 * filtered. A string longer than MAX_SCRUB_TEXT_LENGTH is cut first, and a token the cut would
 * split is dropped whole instead of sent in part.
 */
export function scrubTelemetryText(value: string): string {
  return scrubCapped(value, false);
}

/**
 * Drops the fragment and filters token-shaped query values of one absolute or relative URL. In a
 * whole URL everything after the first "#" is the fragment; the query follows the text rules.
 */
export function scrubTelemetryUrl(value: string): string {
  const hash = value.indexOf("#");
  return scrubTelemetryText(hash < 0 ? value : value.slice(0, hash));
}

/** Past this depth or this many values a payload is replaced, never sent unread. */
export const MAX_SCRUB_DEPTH = 24;
export const MAX_SCRUB_VALUES = 20_000;

type WalkState = { values: number; ancestors: Set<object> };

function isPlainObject(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function walk(value: unknown, depth: number, state: WalkState): unknown {
  if (typeof value !== "string" && (typeof value !== "object" || value === null)) return value;
  state.values += 1;
  if (state.values > MAX_SCRUB_VALUES || depth > MAX_SCRUB_DEPTH) return FILTERED_URL_VALUE;
  if (typeof value === "string") return scrubTelemetryText(value);
  // Class instances, such as a DOM node or an Error passed to console, are neither copied nor
  // changed; the SDK normalizes them into plain data before the event hooks, which walk it again.
  if (!Array.isArray(value) && !isPlainObject(value)) return value;
  if (state.ancestors.has(value)) return FILTERED_URL_VALUE;
  state.ancestors.add(value);
  // A container whose contents are already clean is returned as it is, so nothing is copied.
  let result: unknown = value;
  if (Array.isArray(value)) {
    const items = value.map((item) => walk(item, depth + 1, state));
    if (items.some((item, index) => item !== value[index])) result = items;
  } else {
    const copy: Record<string, unknown> = Object.create(Object.getPrototypeOf(value));
    let changed = false;
    for (const [key, item] of Object.entries(value)) {
      const nextKey = scrubTelemetryText(key);
      const next = walk(item, depth + 1, state);
      copy[nextKey] = next;
      changed ||= nextKey !== key || next !== item;
    }
    if (changed) result = copy;
  }
  state.ancestors.delete(value);
  return result;
}

/** Scrubs every string of a payload through nested objects and arrays; the input is not changed. */
export function scrubTelemetryValue<T>(value: T): T {
  return walk(value, 0, { values: 0, ancestors: new Set() }) as T;
}

/** A query string carries no "?" of its own, so its token-shaped values are filtered here. */
function scrubQueryString(query: unknown): unknown {
  if (typeof query === "string") return scrubCapped(query, true);
  const filtered = (value: unknown) =>
    typeof value === "string" && carriesToken(value) ? FILTERED_URL_VALUE : value;
  if (Array.isArray(query))
    return query.map((pair) =>
      Array.isArray(pair) && pair.length === 2 ? [pair[0], filtered(pair[1])] : pair,
    );
  if (query && typeof query === "object")
    return Object.fromEntries(Object.entries(query).map(([key, value]) => [key, filtered(value)]));
  return query;
}

function scrubEvent<T extends object>(event: T): T {
  const scrubbed = scrubTelemetryValue(event) as T & { request?: { query_string?: unknown } };
  if (scrubbed.request && scrubbed.request.query_string !== undefined)
    scrubbed.request.query_string = scrubQueryString(scrubbed.request.query_string);
  return scrubbed;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  return scrubTelemetryValue(breadcrumb);
}

export function scrubErrorEvent<T extends object>(event: T): T {
  return scrubEvent(event);
}

/** One span, either inside a transaction or sent on its own. */
export function scrubSpan<T extends object>(span: T): T {
  return scrubTelemetryValue(span);
}

export function scrubTransactionEvent<T extends object>(event: T): T {
  return scrubEvent(event);
}
