import { hasGscCreatorProfilePrefix, parseGscProperty } from "./gsc-property";

export type PropertyNormalizationResult<ErrorCode extends string> =
  | { ok: true; value: string }
  | { error: { code: ErrorCode; message: string }; ok: false };

export type Ga4PropertyErrorCode = "empty" | "measurement-id" | "universal-analytics" | "invalid";
export type GscPropertyErrorCode = "invalid";

function ga4PropertyError(
  code: Ga4PropertyErrorCode,
  input: string,
): PropertyNormalizationResult<Ga4PropertyErrorCode> {
  let message: string;
  if (code === "empty") {
    message = "Enter a Property ID first.";
  } else if (code === "measurement-id") {
    message = `${input} is a Measurement ID. You need the numeric Property ID - they live on the same Google Analytics screen.`;
  } else if (code === "universal-analytics") {
    message = `${input} is a Universal Analytics tracking ID. You need the numeric Property ID - see the note above.`;
  } else {
    message = `${input} is not a Property ID. Property IDs are digits only - see the note above for where to find yours.`;
  }
  return { error: { code, message }, ok: false };
}

export function normalizeGa4PropertyId(
  input: string,
): PropertyNormalizationResult<Ga4PropertyErrorCode> {
  const value = input.trim();
  if (!value) return ga4PropertyError("empty", value);
  if (/^G-/i.test(value)) return ga4PropertyError("measurement-id", value);
  if (/^UA-/i.test(value)) return ga4PropertyError("universal-analytics", value);
  if (/^\d+$/.test(value)) return { ok: true, value };

  const resourceName = /^properties\/(\d+)$/i.exec(value);
  if (resourceName) return { ok: true, value: resourceName[1] };
  return ga4PropertyError("invalid", value);
}

export function normalizeGscProperty(
  input: string,
): PropertyNormalizationResult<GscPropertyErrorCode> {
  return normalizeProperty(input, false);
}

export function normalizeStoredGscProperty(
  input: string,
): PropertyNormalizationResult<GscPropertyErrorCode> {
  return normalizeProperty(input, true);
}

function normalizeProperty(
  input: string,
  allowLegacyDomain: boolean,
): PropertyNormalizationResult<GscPropertyErrorCode> {
  const parsed = parseGscProperty(input, allowLegacyDomain);
  if (parsed) return { ok: true, value: parsed.value };
  const display = hasGscCreatorProfilePrefix(input)
    ? "The creator profile identifier"
    : JSON.stringify(input.trim());
  return {
    error: {
      code: "invalid",
      message:
        `${display} is not a valid Search Console property. ` +
        "Select sc-domain:example.com, a full http:// or https:// URL, or a platform property from Google Search Console.",
    },
    ok: false,
  };
}
