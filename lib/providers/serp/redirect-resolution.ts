import { ProviderUsagePersistenceError } from "@/lib/providers/usage";
import { isGoogleRedirectUrl, isResolvableRedirect } from "./google-redirect";

export type RedirectMapping = { goto?: unknown; url?: unknown };
export type RedirectTransport = (urls: readonly string[]) => Promise<readonly RedirectMapping[]>;
export type RedirectRow = { type?: string; url?: string; domain?: string };
export type RedirectResolution = {
  originalUrl: string | null;
  status: "not_redirect" | "resolved" | "unresolved";
  url: string | null;
};

/** Mirrors the redirect guard of the organic decision: every such row is indeterminate. */
export function isRedirectRow(value: unknown): value is RedirectRow & { url: string } {
  const row = rowValue(value);
  return row?.type === "organic" && typeof row.url === "string" && isGoogleRedirectUrl(row.url);
}

export { isResolvableRedirect } from "./google-redirect";

function destination(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password &&
      !isGoogleRedirectUrl(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

function rowValue(value: unknown): RedirectRow | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RedirectRow)
    : null;
}

function resolvableUrls(rows: readonly unknown[]) {
  return [
    ...new Set(
      rows.flatMap((value) => {
        const row = rowValue(value);
        return row?.type === "organic" && isResolvableRedirect(row.url) ? [row.url] : [];
      }),
    ),
  ];
}

function applyMappings<T>(
  rows: readonly T[],
  urls: readonly string[],
  mappings: ReadonlyMap<string, string>,
  failed: boolean,
) {
  const resolutions: RedirectResolution[] = rows.map((value) => {
    if (!isRedirectRow(value)) return { originalUrl: null, status: "not_redirect", url: null };
    // A redirect the converter cannot accept stays unresolved, so the decision guard still applies.
    const resolved = isResolvableRedirect(value.url) ? (mappings.get(value.url) ?? null) : null;
    return { originalUrl: value.url, status: resolved ? "resolved" : "unresolved", url: resolved };
  });
  const candidates = mappings.size
    ? rows.map((value, index) => {
        const url = resolutions[index]?.url;
        if (!rowValue(value) || !url) return value;
        return { ...(value as T & RedirectRow), url, domain: new URL(url).hostname };
      })
    : rows;
  return {
    candidates,
    failed,
    mappings: Object.fromEntries(mappings),
    resolutions,
    /** Whether another conversion could still resolve a row. */
    retryable: urls.some((url) => !mappings.has(url)),
  };
}

export type RedirectRowsResolution<T> = ReturnType<typeof applyMappings<T>>;

/** Describes redirect rows without converting them; candidates are the original rows. */
export function unresolvedRows<T>(rows: readonly T[]): RedirectRowsResolution<T> {
  return applyMappings(rows, resolvableUrls(rows), new Map(), false);
}

export type ResolveRedirectOptions = { batchSize?: number; concurrency?: number };

function positiveInt(value: number | undefined, fallback: number, max: number) {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(max, Math.trunc(value)));
}

export async function resolveRedirectRows<T>(
  rows: readonly T[],
  transport: RedirectTransport,
  previous: Readonly<Record<string, string>> = {},
  options?: ResolveRedirectOptions,
): Promise<RedirectRowsResolution<T>> {
  const urls = resolvableUrls(rows);
  const mappings = new Map<string, string>();
  for (const url of urls) {
    const resolved = destination(previous[url]);
    if (resolved) mappings.set(url, resolved);
  }
  const remaining = urls.filter((url) => !mappings.has(url));
  const batchSize = positiveInt(options?.batchSize, 100, 100);
  const concurrency = positiveInt(options?.concurrency, 1, 100);
  const batches: string[][] = [];
  for (let offset = 0; offset < remaining.length; offset += batchSize) {
    batches.push(remaining.slice(offset, offset + batchSize));
  }
  let nextIndex = 0;
  let failed = false;
  let persistenceError: ProviderUsagePersistenceError | null = null;
  const workerCount = Math.min(concurrency, batches.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (persistenceError === null) {
      const index = nextIndex++;
      if (index >= batches.length) return;
      const batch = batches[index];
      try {
        const accepted = new Set(batch);
        for (const entry of await transport(batch)) {
          if (typeof entry.goto !== "string" || !accepted.has(entry.goto)) continue;
          const resolved = destination(entry.url);
          if (resolved) mappings.set(entry.goto, resolved);
        }
      } catch (error) {
        if (error instanceof ProviderUsagePersistenceError) {
          persistenceError ??= error;
          return;
        }
        failed = true;
      }
    }
  });
  await Promise.all(workers);
  if (persistenceError) throw persistenceError;
  const orderedMappings = new Map<string, string>();
  for (const url of urls) {
    const resolved = mappings.get(url);
    if (resolved) orderedMappings.set(url, resolved);
  }
  return applyMappings(rows, urls, orderedMappings, failed);
}
