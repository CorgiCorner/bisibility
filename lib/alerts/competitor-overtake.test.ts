import { describe, expect, it } from "vitest";
import { findOvertakingCompetitors, matchesCompetitorOvertake } from "./competitor-overtake";
import { ANY_TRACKED_COMPETITOR } from "./schema";

describe("matchesCompetitorOvertake", () => {
  it("matches exact normalized domain overtake while ignoring already-ahead domains", () => {
    expect(
      matchesCompetitorOvertake("rival.com", ["other.com"], ["www.rival.com", "other.com"]),
    ).toBe(true);
    expect(matchesCompetitorOvertake("rival.com", ["rival.com"], ["rival.com"])).toBe(false);
    expect(matchesCompetitorOvertake("rival.com", [], ["untracked.com"])).toBe(false);
  });

  it("matches ANY_TRACKED_COMPETITOR (*) with subdomain rollup and no false overtake across sibling subdomains", () => {
    expect(
      findOvertakingCompetitors(
        ANY_TRACKED_COMPETITOR,
        ["known-a.com"],
        ["known-a.com", "known-b.com", "shop.known-c.com"],
        ["known-c.com", "known-a.com", "known-b.com"],
      ),
    ).toEqual(["known-b.com", "known-c.com"]);

    expect(
      matchesCompetitorOvertake(
        ANY_TRACKED_COMPETITOR,
        ["shop.rival.com"],
        ["rival.com"],
        ["rival.com"],
      ),
    ).toBe(false);

    expect(
      findOvertakingCompetitors(
        ANY_TRACKED_COMPETITOR,
        [],
        ["shop.rival.com"],
        ["rival.com", "shop.rival.com"],
      ),
    ).toEqual(["shop.rival.com"]);

    expect(
      matchesCompetitorOvertake(
        ANY_TRACKED_COMPETITOR,
        ["known-a.com"],
        ["known-a.com", "random-site.com"],
        ["known-a.com", "known-b.com"],
      ),
    ).toBe(false);

    expect(matchesCompetitorOvertake(ANY_TRACKED_COMPETITOR, [], ["known-a.com"], [])).toBe(false);
  });
});
