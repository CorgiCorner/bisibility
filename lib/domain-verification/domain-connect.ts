import { resolveTxt } from "node:dns/promises";
import {
  buildDomainConnectApplyUrl,
  buildDomainConnectPreviewUrl,
  buildDomainConnectQueryString,
  DEFAULT_DOMAIN_CONNECT_KEY_NAME,
  DEFAULT_DOMAIN_CONNECT_PROVIDER_ID,
  DEFAULT_DOMAIN_CONNECT_SERVICE_ID,
  DOMAIN_CONNECT_PUBKEY_DOMAIN,
  type DomainConnectConfig,
  type DomainConnectEnv,
  formatDomainConnectPublicKeyTxtRecords,
  getDomainConnectConfig,
  isDomainConnectSigningConfigured,
  isPublicHostname,
  normalizePrivateKeyPem,
  validateDomainConnectHttpsUrl,
  verifyDomainConnectSignature,
} from "./domain-connect-signing";

export {
  buildDomainConnectApplyUrl,
  buildDomainConnectPreviewUrl,
  buildDomainConnectQueryString,
  DEFAULT_DOMAIN_CONNECT_KEY_NAME,
  DEFAULT_DOMAIN_CONNECT_PROVIDER_ID,
  DEFAULT_DOMAIN_CONNECT_SERVICE_ID,
  DOMAIN_CONNECT_PUBKEY_DOMAIN,
  type DomainConnectConfig,
  type DomainConnectEnv,
  formatDomainConnectPublicKeyTxtRecords,
  getDomainConnectConfig,
  isDomainConnectSigningConfigured,
  isPublicHostname,
  normalizePrivateKeyPem,
  validateDomainConnectHttpsUrl,
  verifyDomainConnectSignature,
};

const TXT_TIMEOUT_MS = 2_500;
const HTTP_TIMEOUT_MS = 3_000;
const TXT_VALUE_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?:\/[a-zA-Z0-9._~/-]*)?$/;

export type DomainConnectTemplateStatus = "supported" | "not_onboarded" | "unknown";

export type DomainConnectDiscovery =
  | {
      supported: false;
      reason: "no_record" | "settings_error" | "invalid_settings";
      txtValue: string | null;
    }
  | {
      supported: true;
      txtValue: string;
      providerId: string;
      providerName: string;
      providerDisplayName: string;
      urlSyncUX: string;
      urlAPI: string;
      templateStatus: DomainConnectTemplateStatus;
      templateHttpStatus: number | null;
      signingConfigured: boolean;
      ready: boolean;
    };

export function parseDomainConnectTxtRecord(records: string[][]): string | null {
  for (const chunks of records) {
    const candidate = chunks.join("").trim().replace(/\/+$/, "");
    if (!candidate || candidate.includes("..")) continue;
    if (!TXT_VALUE_RE.test(candidate)) continue;
    const host = candidate.split("/", 1)[0] ?? "";
    if (!isPublicHostname(host)) continue;
    return candidate;
  }
  return null;
}

async function resolveDomainConnectTxt(
  domain: string,
  resolve: (host: string) => Promise<string[][]>,
  timeoutMs: number,
): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const records = await Promise.race([
      resolve(`_domainconnect.${domain}`),
      new Promise<string[][]>((resolveTimeout) => {
        timer = setTimeout(() => resolveTimeout([]), timeoutMs);
      }),
    ]);
    return parseDomainConnectTxtRecord(records);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverDomainConnect(
  domain: string,
  deps: {
    resolveTxt?: (host: string) => Promise<string[][]>;
    fetchFn?: typeof fetch;
    env?: DomainConnectEnv;
    timeoutMs?: number;
  } = {},
): Promise<DomainConnectDiscovery> {
  const txtTimeoutMs = deps.timeoutMs ?? TXT_TIMEOUT_MS;
  const httpTimeoutMs = deps.timeoutMs ?? HTTP_TIMEOUT_MS;
  const resolveTxtFn = deps.resolveTxt ?? resolveTxt;
  const fetchFn = deps.fetchFn ?? fetch;
  const config = getDomainConnectConfig(deps.env);
  const signingConfigured = config.privateKeyPem !== null;

  const txtValue = await resolveDomainConnectTxt(domain, resolveTxtFn, txtTimeoutMs);
  if (!txtValue) {
    return { supported: false, reason: "no_record", txtValue: null };
  }

  const settingsUrl = validateDomainConnectHttpsUrl(
    `https://${txtValue}/v2/${encodeURIComponent(domain)}/settings`,
  );
  if (!settingsUrl) {
    return { supported: false, reason: "invalid_settings", txtValue };
  }

  let settingsResponse: Response;
  try {
    settingsResponse = await fetchFn(settingsUrl, {
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(httpTimeoutMs),
    });
  } catch {
    return { supported: false, reason: "settings_error", txtValue };
  }

  if (!settingsResponse.ok) {
    return { supported: false, reason: "settings_error", txtValue };
  }

  let settingsBody: Record<string, unknown>;
  try {
    const parsed = (await settingsResponse.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { supported: false, reason: "invalid_settings", txtValue };
    }
    settingsBody = parsed as Record<string, unknown>;
  } catch {
    return { supported: false, reason: "invalid_settings", txtValue };
  }

  const urlSyncUX = validateDomainConnectHttpsUrl(settingsBody.urlSyncUX);
  const urlAPI = validateDomainConnectHttpsUrl(settingsBody.urlAPI ?? `https://${txtValue}`);
  if (!urlSyncUX || !urlAPI) {
    return { supported: false, reason: "invalid_settings", txtValue };
  }

  const providerId =
    typeof settingsBody.providerId === "string" && settingsBody.providerId.trim()
      ? settingsBody.providerId.trim()
      : txtValue.split("/", 1)[0] || "dns-provider";
  const providerName =
    typeof settingsBody.providerName === "string" && settingsBody.providerName.trim()
      ? settingsBody.providerName.trim()
      : providerId;
  const providerDisplayName =
    typeof settingsBody.providerDisplayName === "string" && settingsBody.providerDisplayName.trim()
      ? settingsBody.providerDisplayName.trim()
      : providerName;

  const templateUrl = `${urlAPI}/v2/domainTemplates/providers/${encodeURIComponent(config.providerId)}/services/${encodeURIComponent(config.serviceId)}`;
  let templateStatus: DomainConnectTemplateStatus = "unknown";
  let templateHttpStatus: number | null = null;
  try {
    const templateResponse = await fetchFn(templateUrl, {
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(httpTimeoutMs),
    });
    templateHttpStatus = templateResponse.status;
    if (templateResponse.status === 200) {
      templateStatus = "supported";
    } else if (templateResponse.status === 404) {
      templateStatus = "not_onboarded";
    }
  } catch {
    templateStatus = "unknown";
    templateHttpStatus = null;
  }

  return {
    supported: true,
    txtValue,
    providerId,
    providerName,
    providerDisplayName,
    urlSyncUX,
    urlAPI,
    templateStatus,
    templateHttpStatus,
    signingConfigured,
    ready: templateStatus === "supported" && signingConfigured,
  };
}
