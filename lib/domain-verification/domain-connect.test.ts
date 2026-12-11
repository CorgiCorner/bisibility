import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  buildDomainConnectApplyUrl,
  discoverDomainConnect,
  formatDomainConnectPublicKeyTxtRecords,
  parseDomainConnectTxtRecord,
  validateDomainConnectHttpsUrl,
  verifyDomainConnectSignature,
} from "./domain-connect";

describe("domain-connect protocol", () => {
  it("parses valid _domainconnect TXT records and rejects unsafe hosts", () => {
    expect(parseDomainConnectTxtRecord([["api.cloudflare.com/client/v4/dns/domainconnect/"]])).toBe(
      "api.cloudflare.com/client/v4/dns/domainconnect",
    );
    expect(parseDomainConnectTxtRecord([["127.0.0.1/domainconnect"]])).toBeNull();
    expect(parseDomainConnectTxtRecord([["[::1]/domainconnect"]])).toBeNull();
    expect(parseDomainConnectTxtRecord([["localhost/domainconnect"]])).toBeNull();
    expect(parseDomainConnectTxtRecord([["dc.internal/domainconnect"]])).toBeNull();
    expect(parseDomainConnectTxtRecord([["api.cloudflare.com/../etc"]])).toBeNull();
    expect(parseDomainConnectTxtRecord([["http://api.cloudflare.com"]])).toBeNull();
  });

  it("validates HTTPS URLs cleanly", () => {
    expect(validateDomainConnectHttpsUrl("https://dash.cloudflare.com/domainconnect/")).toBe(
      "https://dash.cloudflare.com/domainconnect",
    );
    expect(validateDomainConnectHttpsUrl("http://dash.cloudflare.com/domainconnect")).toBeNull();
    expect(validateDomainConnectHttpsUrl("https://169.254.169.254/latest")).toBeNull();
    expect(validateDomainConnectHttpsUrl("https://dash.cloudflare.com/dc?foo=bar")).toBeNull();
  });

  it("discovers Cloudflare Domain Connect settings and distinguishes 200 vs 404 templates", async () => {
    const resolveTxt = vi.fn(async () => [["api.cloudflare.com/client/v4/dns/domainconnect"]]);
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const privateKeyPem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();

    const makeFetch = (templateStatus: number) =>
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/settings")) {
          return new Response(
            JSON.stringify({
              providerId: "cloudflare.com",
              providerName: "cloudflare",
              providerDisplayName: "Cloudflare",
              urlSyncUX: "https://dash.cloudflare.com/domainconnect",
              urlAPI: "https://api.cloudflare.com/client/v4/dns/domainconnect",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(templateStatus === 200 ? "{}" : '{"error":"unknown template"}', {
          status: templateStatus,
          headers: { "Content-Type": "application/json" },
        });
      }) as unknown as typeof fetch;

    const supportedReady = await discoverDomainConnect("bisibility.com", {
      resolveTxt,
      fetchFn: makeFetch(200),
      env: { DOMAIN_CONNECT_PRIVATE_KEY: privateKeyPem },
    });
    expect(supportedReady).toEqual({
      supported: true,
      txtValue: "api.cloudflare.com/client/v4/dns/domainconnect",
      providerId: "cloudflare.com",
      providerName: "cloudflare",
      providerDisplayName: "Cloudflare",
      urlSyncUX: "https://dash.cloudflare.com/domainconnect",
      urlAPI: "https://api.cloudflare.com/client/v4/dns/domainconnect",
      templateStatus: "supported",
      templateHttpStatus: 200,
      signingConfigured: true,
      ready: true,
    });

    const supportedUnsigned = await discoverDomainConnect("bisibility.com", {
      resolveTxt,
      fetchFn: makeFetch(200),
      env: {},
    });
    expect(supportedUnsigned).toMatchObject({
      supported: true,
      templateStatus: "supported",
      signingConfigured: false,
      ready: false,
    });

    const notOnboarded = await discoverDomainConnect("bisibility.com", {
      resolveTxt,
      fetchFn: makeFetch(404),
      env: { DOMAIN_CONNECT_PRIVATE_KEY: privateKeyPem },
    });
    expect(notOnboarded).toMatchObject({
      supported: true,
      templateStatus: "not_onboarded",
      templateHttpStatus: 404,
      ready: false,
    });

    const noRecord = await discoverDomainConnect("example.org", {
      resolveTxt: vi.fn(async () => []),
      fetchFn: vi.fn() as unknown as typeof fetch,
      env: {},
    });
    expect(noRecord).toEqual({ supported: false, reason: "no_record", txtValue: null });
  });

  it("signs synchronous Domain Connect apply URLs with RSA-SHA256 and detects tampering", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const privateKeyPem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
    const publicKeyPem = publicKey.export({ format: "pem", type: "spki" }).toString();

    const applyUrl = buildDomainConnectApplyUrl({
      urlSyncUX: "https://dash.cloudflare.com/domainconnect",
      domain: "bisibility.com",
      token: "ABCDEF234567",
      redirectUri: "https://bisibility.com/app/settings?domainConnect=returned",
      env: { DOMAIN_CONNECT_PRIVATE_KEY: privateKeyPem },
    });

    const parsed = new URL(applyUrl);
    expect(parsed.origin + parsed.pathname).toBe(
      "https://dash.cloudflare.com/domainconnect/v2/domainTemplates/providers/bisibility.com/services/domain-verification/apply",
    );
    expect([...parsed.searchParams.keys()].at(-1)).toBe("sig");
    expect(parsed.searchParams.get("key")).toBe("_dck1");
    expect(verifyDomainConnectSignature(applyUrl, publicKeyPem)).toBe(true);

    expect(
      verifyDomainConnectSignature(applyUrl.replace("ABCDEF234567", "TAMPERED"), publicKeyPem),
    ).toBe(false);
    expect(
      verifyDomainConnectSignature(
        applyUrl.replace("domain=bisibility.com", "domain=evil.com"),
        publicKeyPem,
      ),
    ).toBe(false);
    expect(
      verifyDomainConnectSignature(
        applyUrl.replace("domainConnect%3Dreturned", "domainConnect%3Dx"),
        publicKeyPem,
      ),
    ).toBe(false);
  });

  it("splits SPKI public keys into compliant <=255-byte TXT chunks", () => {
    const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const publicKeyPem = publicKey.export({ format: "pem", type: "spki" }).toString();
    const records = formatDomainConnectPublicKeyTxtRecords(publicKeyPem);

    expect(records.length).toBeGreaterThanOrEqual(2);
    for (const [index, record] of records.entries()) {
      expect(record.length).toBeLessThanOrEqual(255);
      expect(record.startsWith(`p=${index + 1},a=RS256,d=`)).toBe(true);
    }

    const reconstructed = records.map((entry) => entry.replace(/^p=\d+,a=RS256,d=/, "")).join("");
    const expectedDer = publicKeyPem
      .replace(/-----BEGIN PUBLIC KEY-----/g, "")
      .replace(/-----END PUBLIC KEY-----/g, "")
      .replace(/\s+/g, "");
    expect(reconstructed).toBe(expectedDer);
  });
});
