import { paymentQuote } from "@/components/action-payment/payment-test-fixture";
import { renderWithCompetitorsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { DiscoverOrganicCompetitorsAction } from "@/lib/actions/competitors";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrganicCompetitorDiscoveryCard } from "./OrganicCompetitorDiscoveryCard";

vi.mock("@/lib/actions/action-payment", () => ({
  assessActionPaymentsAction: vi.fn(async () => ({
    allowed: true,
    reason: null,
    charges: [paymentQuote().charge],
  })),
}));

beforeEach(() => {
  routerMock.refresh.mockReset();
});

async function confirmReviewModal() {
  const dialog = await screen.findByRole("dialog", { name: "Review cost" });
  const start = within(dialog).getByRole("button", { name: "Start" });
  await waitFor(() => expect(start).toBeEnabled());
  fireEvent.click(start);
}

describe("OrganicCompetitorDiscoveryCard", () => {
  it("runs priced discovery after modal confirmation and allows one-click adding untracked competitors", async () => {
    const quote = paymentQuote();
    const discover = vi.fn(async (raw: unknown) => {
      const input = raw as { estimateOnly?: boolean };
      if (input.estimateOnly) {
        return {
          cached: false,
          costCents: 1.5,
          estimate: true,
          estimatedCostCents: 1.5,
          ok: true,
          payment: quote,
          paymentOptions: [quote.option],
          provider: "dataforseo",
          target: "acme.com",
        };
      }
      return {
        cached: false,
        costCents: 1.5,
        fetchedAt: "2026-07-24T12:00:00.000Z",
        ok: true,
        payment: {
          actionId: "disc_1",
          charge: { ...quote.charge, certainty: "measured" as const },
          option: quote.option,
          quoteId: quote.id,
          state: "settled" as const,
        },
        provider: "dataforseo",
        rows: [
          {
            avgPosition: 8.5,
            domain: "tracked-rival.io",
            estimatedTraffic: 5100,
            etv: 5100,
            intersections: 140,
            organicKeywords: 900,
            visibilityOverlapPct: 40,
          },
          {
            avgPosition: 12.1,
            domain: "new-rival.com",
            estimatedTraffic: 2400,
            etv: 2400,
            intersections: 82,
            organicKeywords: 420,
            visibilityOverlapPct: 21,
          },
        ],
        target: "acme.com",
        totalCount: 2,
      };
    });
    const addCompetitor = vi.fn(async () => ({ ok: true }));

    render(
      <OrganicCompetitorDiscoveryCard
        addCompetitorAction={addCompetitor}
        canCreate
        discoverAction={discover as unknown as DiscoverOrganicCompetitorsAction}
        projectDomain="acme.com"
        projectId="prj_1"
        trackedDomains={["www.tracked-rival.io"]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Discover competitors/i }));
    await confirmReviewModal();

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "tracked-rival.io" })).toHaveAttribute(
        "href",
        "/app/prj_1/domain-overview?domain=tracked-rival.io",
      );
    });
    expect(screen.getByRole("link", { name: "new-rival.com" })).toHaveAttribute(
      "href",
      "/app/prj_1/domain-overview?domain=new-rival.com",
    );
    expect(screen.getByText("Tracked")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => {
      expect(addCompetitor).toHaveBeenCalledWith({ domain: "new-rival.com", projectId: "prj_1" });
    });
    expect(routerMock.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument();
  });

  it("clears stale rows on limit change and ignores out-of-order cache responses", async () => {
    let resolveSlow!: (value: unknown) => void;
    const readCached = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSlow = resolve;
          }),
      )
      .mockResolvedValueOnce({
        fetchedAt: "2026-07-25T10:00:00.000Z",
        languageCode: "en",
        locationCode: 2840,
        rows: [
          {
            avgPosition: 5,
            domain: "fast-100.io",
            estimatedTraffic: 9000,
            etv: 9000,
            intersections: 200,
            organicKeywords: 1200,
            visibilityOverlapPct: 50,
          },
        ],
      });
    const discover = vi.fn(async () => ({
      estimate: true,
      ok: true,
      estimatedCostCents: 1,
      cached: false,
      costCents: 1,
      provider: "dataforseo",
      target: "acme.com",
    }));

    render(
      <OrganicCompetitorDiscoveryCard
        canCreate
        discoverAction={discover as unknown as DiscoverOrganicCompetitorsAction}
        discoveryContext={{
          catalogScopes: [],
          defaultScope: {
            countryCode: "US",
            countryName: "United States",
            languageCode: "en",
            languageLabel: "English",
            providerLocationCode: 2840,
            researchAvailable: true,
          },
          providerAvailable: true,
          trackedScopes: [],
        }}
        initialFetchedAt="2026-07-24T12:00:00.000Z"
        initialRows={[
          {
            avgPosition: 9,
            domain: "initial-25.com",
            estimatedTraffic: 1000,
            etv: 1000,
            intersections: 40,
            organicKeywords: 300,
            visibilityOverlapPct: 10,
          },
        ]}
        locationCode={2840}
        languageCode="en"
        projectDomain="acme.com"
        projectId="prj_1"
        readCachedAction={readCached as never}
        trackedDomains={[]}
      />,
    );

    expect(screen.getByRole("link", { name: "initial-25.com" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Result limit" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "50" }));
    expect(screen.queryByRole("link", { name: "initial-25.com" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Result limit" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "100" }));
    expect(await screen.findByRole("link", { name: "fast-100.io" })).toBeInTheDocument();

    resolveSlow({
      fetchedAt: "2026-07-23T10:00:00.000Z",
      languageCode: "en",
      locationCode: 2840,
      rows: [
        {
          avgPosition: 12,
          domain: "stale-50.io",
          estimatedTraffic: 500,
          etv: 500,
          intersections: 20,
          organicKeywords: 100,
          visibilityOverlapPct: 5,
        },
      ],
    });
    await waitFor(() => expect(readCached).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("link", { name: "stale-50.io" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "fast-100.io" })).toBeInTheDocument();
  });

  it("clears obsolete selections after a discovery refresh returns a new domain set", async () => {
    const quote = paymentQuote();
    let refreshCall = 0;
    const discover = vi.fn(async (raw: unknown) => {
      const input = raw as { estimateOnly?: boolean };
      if (input.estimateOnly) {
        return {
          cached: false,
          costCents: 1.5,
          estimate: true,
          estimatedCostCents: 1.5,
          ok: true,
          payment: quote,
          paymentOptions: [quote.option],
          provider: "dataforseo",
          target: "acme.com",
        };
      }
      refreshCall += 1;
      const domain = refreshCall === 1 ? "old-rival.com" : "fresh-rival.com";
      return {
        cached: false,
        costCents: 1.5,
        fetchedAt: `2026-07-24T12:0${refreshCall}:00.000Z`,
        ok: true,
        provider: "dataforseo",
        rows: [
          {
            avgPosition: 10,
            domain,
            estimatedTraffic: 1200,
            etv: 1200,
            intersections: 50,
            organicKeywords: 300,
            visibilityOverlapPct: 18,
          },
        ],
        target: "acme.com",
        totalCount: 1,
      };
    });
    const addCompetitor = vi.fn(async () => ({ ok: true }));

    render(
      <OrganicCompetitorDiscoveryCard
        addCompetitorAction={addCompetitor}
        canCreate
        discoverAction={discover as unknown as DiscoverOrganicCompetitorsAction}
        projectDomain="acme.com"
        projectId="prj_1"
        trackedDomains={[]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Discover competitors/i }));
    await confirmReviewModal();
    const oldCheckbox = await screen.findByRole("checkbox", { name: "old-rival.com" });
    fireEvent.click(oldCheckbox);
    expect(screen.getByRole("button", { name: "Track 1" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    await confirmReviewModal();
    await screen.findByRole("link", { name: "fresh-rival.com" });

    expect(screen.queryByRole("button", { name: /Track \d+/i })).not.toBeInTheDocument();
    expect(addCompetitor).not.toHaveBeenCalled();
  });
});
