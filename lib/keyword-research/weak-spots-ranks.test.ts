import { describe, expect, it, vi } from "vitest";
import { applyDomainRanks } from "./weak-spots-ranks";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/provider-lookups/cache", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

const host = "shop.example.com";
const check = {
  checkedAt: new Date("2026-12-22T00:00:00Z"),
  results: [
    { domain: host, domainRank: null, position: 1, rankChecked: false, title: null, url: null },
  ],
};

function ranked(own: number | null | undefined, main?: number | null) {
  const ranks = new Map<string, number | null>();
  if (own !== undefined) ranks.set(host, own);
  if (main !== undefined) ranks.set("example.com", main);
  const { domainRank, rankChecked } = applyDomainRanks(check, ranks).results[0];
  return { domainRank, rankChecked };
}

describe("applyDomainRanks", () => {
  it.each([
    ["keeps the rank of the host itself", 40, 700, 40],
    ["uses the main domain when the subdomain has no links", 0, 700, 700],
    ["uses the main domain when the subdomain is unknown", null, 700, 700],
    ["keeps zero when neither has links", 0, 0, 0],
    ["keeps zero when only the main domain is unknown", 0, null, 0],
    ["stays unknown when neither is known", null, null, null],
  ])("%s", (_name, own, main, domainRank) => {
    expect(ranked(own, main)).toEqual({ domainRank, rankChecked: true });
  });

  it("asks again while an answer that could change the rank is missing", () => {
    expect(ranked(0)).toEqual({ domainRank: null, rankChecked: false });
    expect(ranked(undefined, undefined)).toEqual({ domainRank: null, rankChecked: false });
    expect(ranked(40)).toEqual({ domainRank: 40, rankChecked: true });
  });
});
