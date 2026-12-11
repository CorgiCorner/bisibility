export type DnsProvider = "cloudflare";

export const CLOUDFLARE_DNS_RECORDS_URL =
  "https://dash.cloudflare.com/?to=/:account/:zone/dns/records";

export const DNS_TXT_RECORD_NAME = "_bisibility";

export function isCloudflareNameserver(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, "");
  return (
    normalized.endsWith(".ns.cloudflare.com") && normalized.length > ".ns.cloudflare.com".length
  );
}
