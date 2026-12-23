import { snakeizeKeys } from "./surface";

const CENTS = ["charged_cents", "held_cents", "limit_cents", "used_cents"];
const MICRO_USD_PER_CENT = 10_000;

function usageMoney(usage: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(usage)) {
    if (key === "cost_micro_usd")
      result.cost_cents = value === null ? null : Number(value) / MICRO_USD_PER_CENT;
    else result[key] = CENTS.includes(key) && typeof value === "string" ? Number(value) : value;
  }
  return result;
}

function convert(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(convert);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === "usage" && item !== null && typeof item === "object" && !Array.isArray(item)
        ? usageMoney(item as Record<string, unknown>)
        : convert(item),
    ]),
  );
}

/** Assistant views as the API returns them: snake_case, and money as USD cents in numbers. */
export function assistantWire(value: unknown): unknown {
  return convert(snakeizeKeys(value));
}
