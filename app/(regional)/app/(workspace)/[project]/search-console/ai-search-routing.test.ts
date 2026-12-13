import {
  searchConsolePreservedQuery,
  searchConsoleTab,
  searchConsoleTabHref,
} from "@/lib/search-index/ui-model";
import { describe, expect, it } from "vitest";

const base = "/app/prj_1/search-console";

describe("Search Console AI tab routing", () => {
  it("selects AI Search from the first query value and defaults invalid values to Performance", () => {
    expect(searchConsoleTab(["ai-search", "performance"])).toBe("ai-search");
    expect(searchConsoleTab("other")).toBe("performance");
  });

  it("keeps shared filters in tab links and limits the AI surface filter to AI Search", () => {
    const query = searchConsolePreservedQuery({
      comparison: "year_over_year",
      google: "select",
      period: ["90", "28"],
      property: "sc-domain:example.com",
      surface: "discover",
      tab: "ai-search",
    });
    const ai = new URL(searchConsoleTabHref(base, query, "ai-search"), "https://example.org");
    const performance = new URL(searchConsoleTabHref(base, ai.search, "performance"), ai);
    expect(Object.fromEntries(ai.searchParams)).toEqual({
      period: "90",
      property: "sc-domain:example.com",
      surface: "discover",
      tab: "ai-search",
    });
    expect(Object.fromEntries(performance.searchParams)).toEqual({
      period: "90",
      property: "sc-domain:example.com",
    });
  });
});
