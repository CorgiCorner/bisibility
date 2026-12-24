type Fields = Record<string, unknown>;

const REDIS_COMMAND_FIELDS = ["db.query.text", "db.statement"];

function isRedis(value: unknown) {
  const fields = value as Fields | null | undefined;
  return (fields?.["db.system.name"] ?? fields?.["db.system"]) === "redis";
}

/**
 * Keeps only the command name of a Redis span, such as "EVAL". The SDK records the whole command,
 * and a key can hold a visitor address: the anonymous rate limit is counted per address.
 */
function withoutRedisArguments(value: Fields): Fields {
  const fields = [
    ...(isRedis(value) ? REDIS_COMMAND_FIELDS : []),
    ...(isRedis(value.data) ? ["description"] : []),
  ].filter((field) => typeof value[field] === "string");
  if (!fields.length) return value;
  return {
    ...value,
    ...Object.fromEntries(
      fields.map((field) => [field, String(value[field]).trim().split(/\s/, 1)[0]]),
    ),
  };
}

/** Prevent credentials in query strings or structured request bodies reaching telemetry. */
export function redactRequestSecrets<T>(value: T, depth = 0): T {
  if (depth > 20) return "[redacted]" as T;
  if (typeof value === "string")
    return value.replace(
      /((?:^|[?&])(?:api_key|access_token|token|password)=)[^&#\s]*/gi,
      "$1[redacted]",
    ) as T;
  if (Array.isArray(value)) return value.map((v) => redactRequestSecrets(v, depth + 1)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(withoutRedisArguments(value as Fields)).map(([key, item]) => [
        key,
        /^(authorization|cookie|password|apiKey|api_key|x-api-key|secret|access_token|edit_token|claim_url)$/i.test(
          key,
        )
          ? "[redacted]"
          : redactRequestSecrets(item, depth + 1),
      ]),
    ) as T;
  }
  return value;
}
export function secretBearingRequest(url: string) {
  try {
    const parsed = new URL(url);
    return ["api_key", "access_token", "password"].some((key) => parsed.searchParams.has(key));
  } catch {
    return false;
  }
}
