import { timingSafeEqual } from "node:crypto";
import { Resolver, resolve4, resolveNs, resolveTxt } from "node:dns/promises";
import { type DnsProvider, isCloudflareNameserver } from "./dns-provider";
import type { CheckResult } from "./model";

const AUTHORITATIVE_TIMEOUT_MS = 2_500;

type SourceTxtLookup = (host: string, domain: string) => Promise<string[][]>;

/**
 * Recursive resolvers cache "no such record" for up to 30 minutes on Cloudflare zones, so a record
 * created a moment ago can look missing. Ask the zone's own nameservers instead. Only Cloudflare
 * nameservers are queried: other NS hosts could point the lookup at an arbitrary address.
 */
export async function resolveTxtAtCloudflare(
  host: string,
  domain: string,
  deps: {
    resolveNs?: (host: string) => Promise<string[]>;
    resolve4?: (host: string) => Promise<string[]>;
    queryTxt?: (servers: string[], host: string) => Promise<string[][]>;
  } = {},
): Promise<string[][]> {
  const nameservers = (await (deps.resolveNs ?? resolveNs)(domain)).filter(isCloudflareNameserver);
  const nameserver = nameservers[0];
  if (!nameserver) return [];
  const servers = await (deps.resolve4 ?? resolve4)(nameserver);
  if (servers.length === 0) return [];
  if (deps.queryTxt) return deps.queryTxt(servers, host);
  const resolver = new Resolver({ timeout: 1_000, tries: 1 });
  resolver.setServers(servers);
  return resolver.resolveTxt(host);
}

export async function checkDnsProof(
  domain: string,
  token: string,
  resolve: (host: string) => Promise<string[][]> = resolveTxt,
  timeoutMs = 5_000,
  resolveAtSource: SourceTxtLookup | null = resolve === resolveTxt ? resolveTxtAtCloudflare : null,
): Promise<CheckResult> {
  const result = await lookUpDnsProof(domain, token, resolve, timeoutMs);
  if (result !== "missing" || !resolveAtSource) return result;
  const atSource = await lookUpDnsProof(
    domain,
    token,
    (host) => resolveAtSource(host, domain),
    Math.min(timeoutMs, AUTHORITATIVE_TIMEOUT_MS),
  );
  return atSource === "verified" ? "verified" : "missing";
}

async function lookUpDnsProof(
  domain: string,
  token: string,
  resolve: (host: string) => Promise<string[][]>,
  timeoutMs: number,
): Promise<CheckResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expected = Buffer.from(`bisibility-site-verification=${token}`);
  try {
    return await Promise.race([
      resolve(`_bisibility.${domain}`).then(
        (records): CheckResult =>
          records.some((chunks) => {
            const value = Buffer.from(chunks.join(""));
            return value.length === expected.length && timingSafeEqual(value, expected);
          })
            ? "verified"
            : "missing",
      ),
      new Promise<CheckResult>((resolve) => {
        timer = setTimeout(() => resolve("timeout"), timeoutMs);
      }),
    ]);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["ENOTFOUND", "ENODATA"].includes(String(error.code))
    )
      return "missing";
    // Resolver errors can contain the query or token; persist only a fixed result.
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

export async function detectDnsProvider(
  domain: string,
  resolve: (host: string) => Promise<string[]> = resolveNs,
  timeoutMs = 2_000,
): Promise<DnsProvider | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      resolve(domain).then((records): DnsProvider | null =>
        records.some((host) => isCloudflareNameserver(host)) ? "cloudflare" : null,
      ),
      new Promise<null>((resolveTimeout) => {
        timer = setTimeout(() => resolveTimeout(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
