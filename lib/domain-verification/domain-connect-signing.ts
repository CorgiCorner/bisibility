import { createSign, createVerify } from "node:crypto";
import { isIP } from "node:net";

export const DEFAULT_DOMAIN_CONNECT_PROVIDER_ID = "bisibility.com";
export const DEFAULT_DOMAIN_CONNECT_SERVICE_ID = "domain-verification";
export const DEFAULT_DOMAIN_CONNECT_KEY_NAME = "_dck1";
export const DOMAIN_CONNECT_PUBKEY_DOMAIN = "domainconnect.bisibility.com";

export type DomainConnectEnv = {
  DOMAIN_CONNECT_PROVIDER_ID?: string;
  DOMAIN_CONNECT_SERVICE_ID?: string;
  DOMAIN_CONNECT_KEY_NAME?: string;
  DOMAIN_CONNECT_PRIVATE_KEY?: string;
};

export type DomainConnectConfig = {
  providerId: string;
  serviceId: string;
  keyName: string;
  privateKeyPem: string | null;
};

function readRuntimeDomainConnectEnv(): DomainConnectEnv {
  return {
    DOMAIN_CONNECT_PROVIDER_ID: process.env.DOMAIN_CONNECT_PROVIDER_ID,
    DOMAIN_CONNECT_SERVICE_ID: process.env.DOMAIN_CONNECT_SERVICE_ID,
    DOMAIN_CONNECT_KEY_NAME: process.env.DOMAIN_CONNECT_KEY_NAME,
    DOMAIN_CONNECT_PRIVATE_KEY: process.env.DOMAIN_CONNECT_PRIVATE_KEY,
  };
}

export function normalizePrivateKeyPem(raw: string | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;

  let candidate = trimmed.replaceAll("\\n", "\n").replaceAll("\r\n", "\n");
  if (!candidate.includes("BEGIN") && /^[A-Za-z0-9+/=\s]+$/.test(candidate)) {
    try {
      const decoded = Buffer.from(candidate.replace(/\s+/g, ""), "base64")
        .toString("utf8")
        .replaceAll("\r\n", "\n")
        .trim();
      if (decoded.includes("BEGIN") && decoded.includes("PRIVATE KEY")) {
        candidate = decoded;
      }
    } catch {
      return null;
    }
  }

  return candidate.includes("BEGIN") && candidate.includes("PRIVATE KEY") ? candidate : null;
}

export function getDomainConnectConfig(env?: DomainConnectEnv): DomainConnectConfig {
  const source = env ?? readRuntimeDomainConnectEnv();
  return {
    providerId: source.DOMAIN_CONNECT_PROVIDER_ID?.trim() || DEFAULT_DOMAIN_CONNECT_PROVIDER_ID,
    serviceId: source.DOMAIN_CONNECT_SERVICE_ID?.trim() || DEFAULT_DOMAIN_CONNECT_SERVICE_ID,
    keyName: source.DOMAIN_CONNECT_KEY_NAME?.trim() || DEFAULT_DOMAIN_CONNECT_KEY_NAME,
    privateKeyPem: normalizePrivateKeyPem(source.DOMAIN_CONNECT_PRIVATE_KEY),
  };
}

export function isDomainConnectSigningConfigured(env?: DomainConnectEnv): boolean {
  return getDomainConnectConfig(env).privateKeyPem !== null;
}

export function isPublicHostname(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, "");
  if (!normalized || normalized.length > 253) return false;
  if (isIP(normalized) !== 0) return false;
  if (normalized === "localhost" || normalized.endsWith(".localhost")) return false;
  if (
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    normalized.endsWith(".arpa")
  ) {
    return false;
  }
  const labels = normalized.split(".");
  if (labels.length < 2) return false;
  return labels.every(
    (label) =>
      label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
  );
}

export function validateDomainConnectHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (!isPublicHostname(url.hostname)) return null;
  return url.href.replace(/\/+$/, "");
}

export function buildDomainConnectQueryString(input: {
  domain: string;
  token: string;
  redirectUri?: string | null;
  state?: string | null;
}): string {
  const params = new URLSearchParams();
  params.set("domain", input.domain);
  params.set("token", input.token);
  if (input.redirectUri) {
    params.set("redirect_uri", input.redirectUri);
  }
  if (input.state) {
    params.set("state", input.state);
  }
  return params.toString();
}

function applyEndpoint(urlSyncUX: string, config: DomainConnectConfig): string {
  const validUx = validateDomainConnectHttpsUrl(urlSyncUX);
  if (!validUx) {
    throw new Error("Invalid Domain Connect urlSyncUX.");
  }
  return `${validUx}/v2/domainTemplates/providers/${encodeURIComponent(config.providerId)}/services/${encodeURIComponent(config.serviceId)}/apply`;
}

export function buildDomainConnectPreviewUrl(input: {
  urlSyncUX: string;
  domain: string;
  token: string;
  redirectUri?: string | null;
  state?: string | null;
  env?: DomainConnectEnv;
}): string {
  const config = getDomainConnectConfig(input.env);
  const base = applyEndpoint(input.urlSyncUX, config);
  const query = buildDomainConnectQueryString(input);
  return `${base}?${query}&key=${encodeURIComponent(config.keyName)}`;
}

export function buildDomainConnectApplyUrl(input: {
  urlSyncUX: string;
  domain: string;
  token: string;
  redirectUri?: string | null;
  state?: string | null;
  env?: DomainConnectEnv;
}): string {
  const config = getDomainConnectConfig(input.env);
  if (!config.privateKeyPem) {
    throw new Error("DOMAIN_CONNECT_PRIVATE_KEY is required to sign Domain Connect URLs.");
  }
  const base = applyEndpoint(input.urlSyncUX, config);
  const unsignedQuery = buildDomainConnectQueryString(input);
  const signer = createSign("RSA-SHA256");
  signer.update(unsignedQuery);
  signer.end();
  const signature = signer.sign(config.privateKeyPem, "base64");
  return `${base}?${unsignedQuery}&key=${encodeURIComponent(config.keyName)}&sig=${encodeURIComponent(signature)}`;
}

export function verifyDomainConnectSignature(applyUrl: string, publicKeyPem: string): boolean {
  let url: URL;
  try {
    url = new URL(applyUrl);
  } catch {
    return false;
  }
  const sig = url.searchParams.get("sig");
  if (!sig) return false;

  const qIndex = applyUrl.indexOf("?");
  if (qIndex === -1) return false;
  const rawQuery = applyUrl.slice(qIndex + 1).split("#", 1)[0] ?? "";
  const signedParts = rawQuery
    .split("&")
    .filter((part) => part.length > 0 && !part.startsWith("key=") && !part.startsWith("sig="));
  if (signedParts.length === 0) return false;

  const verifier = createVerify("RSA-SHA256");
  verifier.update(signedParts.join("&"));
  verifier.end();
  try {
    return verifier.verify(publicKeyPem, sig, "base64");
  } catch {
    return false;
  }
}

export function formatDomainConnectPublicKeyTxtRecords(publicKeyPem: string): string[] {
  const derBase64 = publicKeyPem
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  if (!derBase64) {
    throw new Error("Invalid SPKI public key PEM.");
  }

  const chunkSize = 190;
  const records: string[] = [];
  for (let offset = 0, part = 1; offset < derBase64.length; offset += chunkSize, part += 1) {
    records.push(`p=${part},a=RS256,d=${derBase64.slice(offset, offset + chunkSize)}`);
  }
  return records;
}
