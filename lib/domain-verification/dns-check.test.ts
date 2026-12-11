import { describe, expect, it, vi } from "vitest";
import { checkDnsProof, detectDnsProvider } from "./dns-check";
import { isCloudflareNameserver } from "./dns-provider";

describe("DNS domain proof", () => {
  it("looks up the challenge host and joins TXT chunks", async () => {
    const resolver = vi
      .fn()
      .mockResolvedValue([["other"], ["bisibility-site-", "verification=ABC"]]);
    expect(await checkDnsProof("example.com", "ABC", resolver)).toBe("verified");
    expect(resolver).toHaveBeenCalledWith("_bisibility.example.com");
  });
  it("rejects missing and near-matching records", async () => {
    for (const records of [
      [],
      [["bisibility-site-verification=ABCD"]],
      [["x bisibility-site-verification=ABC"]],
    ])
      expect(await checkDnsProof("example.com", "ABC", async () => records)).toBe("missing");
  });
  it("treats absent DNS records as missing", async () => {
    expect(
      await checkDnsProof("example.com", "ABC", async () => {
        throw { code: "ENODATA" };
      }),
    ).toBe("missing");
  });
  it("bounds a hung resolver and redacts resolver errors", async () => {
    expect(await checkDnsProof("example.com", "ABC", () => new Promise(() => {}), 1)).toBe(
      "timeout",
    );
    expect(
      await checkDnsProof("example.com", "ABC", async () => {
        throw new Error("ABC secret");
      }),
    ).toBe("unavailable");
  });
});

describe("DNS provider detection", () => {
  it("recognizes Cloudflare authoritative nameservers regardless of case or trailing dot", () => {
    expect(isCloudflareNameserver("ada.ns.cloudflare.com")).toBe(true);
    expect(isCloudflareNameserver("BOB.NS.CLOUDFLARE.COM.")).toBe(true);
    expect(isCloudflareNameserver("ns.cloudflare.com")).toBe(false);
    expect(isCloudflareNameserver("ns1.example.org")).toBe(false);
    expect(isCloudflareNameserver("notns.cloudflare.com")).toBe(false);
  });

  it("returns cloudflare when NS lookup contains a Cloudflare nameserver", async () => {
    const resolver = vi.fn().mockResolvedValue(["ada.ns.cloudflare.com", "bob.ns.cloudflare.com"]);
    expect(await detectDnsProvider("example.com", resolver)).toBe("cloudflare");
    expect(resolver).toHaveBeenCalledWith("example.com");
  });

  it("returns null for non-Cloudflare NS, timeouts, and resolver errors", async () => {
    expect(await detectDnsProvider("example.org", async () => ["ns1.example.org"])).toBeNull();
    expect(await detectDnsProvider("example.org", () => new Promise(() => {}), 1)).toBeNull();
    expect(
      await detectDnsProvider("example.org", async () => {
        throw new Error("NXDOMAIN");
      }),
    ).toBeNull();
  });
});
