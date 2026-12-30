import { describe, expect, it, vi } from "vitest";
import { checkDnsProof, detectDnsProvider, resolveTxtAtCloudflare } from "./dns-check";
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

describe("DNS proof at the zone's own nameservers", () => {
  const proof = [["bisibility-site-verification=ABC"]];
  const cachedAbsence = async () => {
    throw { code: "ENOTFOUND" };
  };

  it("finds a new record that the resolver still remembers as absent", async () => {
    const atSource = vi.fn().mockResolvedValue(proof);
    expect(await checkDnsProof("example.com", "ABC", cachedAbsence, 5_000, atSource)).toBe(
      "verified",
    );
    expect(atSource).toHaveBeenCalledWith("_bisibility.example.com", "example.com");
  });

  it("stays missing when the nameservers have no matching record, fail or hang", async () => {
    for (const atSource of [
      async () => [["bisibility-site-verification=OLD"]],
      async () => {
        throw new Error("refused");
      },
      () => new Promise<string[][]>(() => {}),
    ])
      expect(await checkDnsProof("example.com", "ABC", cachedAbsence, 5, atSource)).toBe("missing");
  });

  it("does not ask the nameservers when the first lookup already answered or failed", async () => {
    const atSource = vi.fn().mockResolvedValue(proof);
    expect(await checkDnsProof("example.com", "ABC", async () => proof, 5_000, atSource)).toBe(
      "verified",
    );
    expect(
      await checkDnsProof("example.com", "ABC", () => new Promise(() => {}), 1, atSource),
    ).toBe("timeout");
    expect(atSource).not.toHaveBeenCalled();
  });

  it("queries only Cloudflare nameservers", async () => {
    const resolve4 = vi.fn().mockResolvedValue(["192.0.2.1"]);
    const queryTxt = vi.fn().mockResolvedValue(proof);
    const lookup = (nameservers: string[]) =>
      resolveTxtAtCloudflare("_bisibility.example.com", "example.com", {
        resolveNs: async () => nameservers,
        resolve4,
        queryTxt,
      });

    expect(await lookup(["ns1.example.org"])).toEqual([]);
    expect(resolve4).not.toHaveBeenCalled();
    expect(queryTxt).not.toHaveBeenCalled();

    expect(await lookup(["ns1.example.org", "ada.ns.cloudflare.com"])).toEqual(proof);
    expect(resolve4).toHaveBeenCalledWith("ada.ns.cloudflare.com");
    expect(queryTxt).toHaveBeenCalledWith(["192.0.2.1"], "_bisibility.example.com");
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
