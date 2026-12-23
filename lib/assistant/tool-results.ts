const secret =
  /token|secret|password|authorization|(?:^|_)key(?:$|_)|(?:api|private|access|secret|client)key/i;
function clean(value: unknown, depth: number): unknown {
  if (depth > 6) return "[truncated]";
  if (typeof value === "string")
    return /<\/?[a-z][^>]*>/i.test(value) ? "[HTML omitted]" : value.slice(0, 1500);
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => clean(item, depth + 1));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !secret.test(key))
        .slice(0, 50)
        .map(([key, item]) => [key, clean(item, depth + 1)]),
    );
  return value;
}
/** Keeps the weak spot summary of each keyword and drops the sites behind it. */
function withoutRankingSites(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutRankingSites);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "serp_strength")
      .map(([key, item]) => [key, withoutRankingSites(item)]),
  );
}
const MAX_RESULT_CHARS = 8000;
export function safeAssistantToolResult(value: unknown): unknown {
  for (const candidate of [value, withoutRankingSites(value)]) {
    const sanitized = clean(candidate, 0);
    const encoded = JSON.stringify(sanitized);
    if (encoded && encoded.length <= MAX_RESULT_CHARS) return sanitized;
  }
  return { summary: "Result was too large to include." };
}
