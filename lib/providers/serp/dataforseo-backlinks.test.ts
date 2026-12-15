import { nativeProviderCatalog } from "@/lib/provider-rates/catalog-source";
import { describe, expect, it, vi } from "vitest";
import { createDataForSeoBacklinksMethods } from "./dataforseo-backlinks";
import type { DataForSeoResponse } from "./dataforseo-payload";
import backlinksSuccess from "./fixtures/backlinks/backlinks-success.json";
import historySuccess from "./fixtures/backlinks/history-success.json";
import summarySuccess from "./fixtures/backlinks/summary-success.json";

const credentials = { login: "login", password: "secret" };
const target = {
  includeSubdomains: true,
  target: "acme-store.com",
  targetScope: "site" as const,
};

function response(value: unknown) {
  return value as DataForSeoResponse;
}

describe("createDataForSeoBacklinksMethods", () => {
  it("calls the summary endpoint with the binding payload", async () => {
    const request = vi.fn().mockResolvedValue(response(summarySuccess));
    const methods = createDataForSeoBacklinksMethods({ request });

    await expect(methods.fetchBacklinksSummary(credentials, target)).resolves.toMatchObject({
      costCents: 2,
      summary: { domainRank: 37 },
    });
    expect(request).toHaveBeenCalledWith(
      "https://api.dataforseo.com/v3/backlinks/summary/live",
      credentials,
      {
        backlinks_status_type: "all",
        exclude_internal_backlinks: true,
        include_indirect_links: false,
        include_subdomains: true,
        rank_scale: "one_hundred",
        target: "acme-store.com",
      },
    );
  });

  it("uses the last 12 full months for site history", async () => {
    const request = vi.fn().mockResolvedValue(response(historySuccess));
    const methods = createDataForSeoBacklinksMethods({
      now: () => new Date("2026-07-24T15:00:00.000Z"),
      request,
    });

    await expect(methods.fetchBacklinksHistory(credentials, target)).resolves.toMatchObject({
      costCents: 2,
      rows: [{ month: "2025-07" }, { month: "2025-08" }],
    });
    expect(request).toHaveBeenCalledWith(
      "https://api.dataforseo.com/v3/backlinks/history/live",
      credentials,
      {
        date_from: "2025-07-01",
        date_to: "2026-06-30",
        rank_scale: "one_hundred",
        target: "acme-store.com",
      },
    );
  });

  it("uses the admitted history window even after the calendar month changes", async () => {
    const request = vi.fn().mockResolvedValue(response(historySuccess));
    const methods = createDataForSeoBacklinksMethods({
      now: () => new Date("2026-10-01T00:00:00.000Z"),
      request,
    });
    await methods.fetchBacklinksHistory(credentials, {
      ...target,
      historyWindow: { dateFrom: "2025-09-01", dateTo: "2026-08-31" },
    });
    expect(request).toHaveBeenCalledWith(
      "https://api.dataforseo.com/v3/backlinks/history/live",
      credentials,
      {
        date_from: "2025-09-01",
        date_to: "2026-08-31",
        rank_scale: "one_hundred",
        target: "acme-store.com",
      },
    );
  });

  it("does not make a paid history call for page scope", async () => {
    const request = vi.fn();
    const methods = createDataForSeoBacklinksMethods({ request });

    await expect(
      methods.fetchBacklinksHistory(credentials, {
        ...target,
        target: "https://acme-store.com/products/widget",
        targetScope: "page",
      }),
    ).resolves.toEqual({ costCents: 0, rows: [] });
    expect(request).not.toHaveBeenCalled();
  });

  it("passes rows mode and caps offset at ten times the fetched limit", async () => {
    const request = vi.fn().mockResolvedValue(response(backlinksSuccess));
    const methods = createDataForSeoBacklinksMethods({ request });

    await expect(
      methods.fetchBacklinksRows(credentials, {
        ...target,
        limit: 300,
        mode: "one_per_domain",
        offset: 9_000,
      }),
    ).resolves.toMatchObject({ costCents: 3, totalCount: 1685 });
    expect(request).toHaveBeenCalledWith(
      "https://api.dataforseo.com/v3/backlinks/backlinks/live",
      credentials,
      {
        backlinks_status_type: "all",
        exclude_internal_backlinks: true,
        include_subdomains: true,
        limit: 300,
        mode: "one_per_domain",
        offset: 3_000,
        rank_scale: "one_hundred",
        target: "acme-store.com",
      },
    );
  });

  it("produces pricing-catalog-compatible payloads for summary, history, and backlink rows", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(response(summarySuccess))
      .mockResolvedValueOnce(response(historySuccess))
      .mockResolvedValueOnce(response(backlinksSuccess));
    const methods = createDataForSeoBacklinksMethods({
      now: () => new Date("2026-07-24T15:00:00.000Z"),
      request,
    });

    await methods.fetchBacklinksSummary(credentials, target);
    await methods.fetchBacklinksHistory(credentials, target);
    await methods.fetchBacklinksRows(credentials, {
      ...target,
      limit: 100,
      mode: "as_is",
      offset: 0,
    });

    for (const [url, , payload] of request.mock.calls) {
      const matched = nativeProviderCatalog.match("dataforseo", {
        method: "POST",
        url,
        body: [payload],
      });
      if (matched.operation === "unknown") throw new Error("Expected matched operation");
      expect(matched.options.pricingUnknown).not.toBe("true");
    }
  });

  it("fetches referring domains with catalog-compatible payload and parses rows", async () => {
    const request = vi.fn().mockResolvedValue(
      response({
        status_code: 20000,
        tasks: [
          {
            cost: 0.0276,
            status_code: 20000,
            result: [
              {
                total_count: 42,
                items: [
                  {
                    domain: "publisher.example",
                    rank: 81,
                    backlinks: 14,
                    referring_pages: 6,
                    first_seen: "2026-06-01 00:00:00 +00:00",
                    lost_date: null,
                    backlinks_spam_score: 4,
                    referring_links_attributes: { nofollow: 2 },
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    const methods = createDataForSeoBacklinksMethods({ request });

    const out = await methods.fetchReferringDomains(credentials, {
      ...target,
      limit: 100,
      offset: 0,
    });
    expect(out).toEqual({
      costCents: 2.76,
      totalCount: 42,
      rows: [
        {
          domain: "publisher.example",
          rank: 81,
          backlinks: 14,
          dofollowBacklinks: 12,
          referringPages: 6,
          firstSeen: "2026-06-01 00:00:00 +00:00",
          lostAt: null,
          spamScore: 4,
        },
      ],
    });
    const firstCall = request.mock.calls[0];
    if (!firstCall) throw new Error("Expected referring domains request call");
    const [url, , payload] = firstCall;
    const matched = nativeProviderCatalog.match("dataforseo", {
      method: "POST",
      url,
      body: [payload],
    });
    if (matched.operation === "unknown") throw new Error("Expected referring domains match");
    expect(matched.operation).toMatchObject({ id: "backlinks.referring_domains.live" });
    expect(matched.options).toEqual({ itemCount: "100" });
  });

  it("does not clamp referring domains offset at 10x limit so deep pagination past 1,000 works", async () => {
    const request = vi.fn().mockResolvedValue(
      response({
        status_code: 20000,
        tasks: [{ cost: 0.0276, status_code: 20000, result: [{ total_count: 2500, items: [] }] }],
      }),
    );
    const methods = createDataForSeoBacklinksMethods({ request });
    await methods.fetchReferringDomains(credentials, { ...target, limit: 100, offset: 1200 });
    expect(request).toHaveBeenCalledWith(
      "https://api.dataforseo.com/v3/backlinks/referring_domains/live",
      credentials,
      expect.objectContaining({ limit: 100, offset: 1200 }),
    );
  });
});
