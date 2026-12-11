import { timingSafeEqual } from "node:crypto";
import { resolveNs, resolveTxt } from "node:dns/promises";
import { type DnsProvider, isCloudflareNameserver } from "./dns-provider";
import type { CheckResult } from "./model";

export async function checkDnsProof(
  domain: string,
  token: string,
  resolve: (host: string) => Promise<string[][]> = resolveTxt,
  timeoutMs = 5_000,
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
