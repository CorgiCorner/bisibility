import { paymentQuote } from "@/components/action-payment/payment-test-fixture";
import { renderWithBacklinksMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { LoadReferringDomainsAction } from "@/lib/actions/backlinks";
import type { ReferringDomainsPageData } from "@/lib/backlinks/types";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { BacklinksReferringDomainsPanel } from "./BacklinksReferringDomainsPanel";

vi.mock("@/lib/actions/action-payment", () => ({
  assessActionPaymentsAction: vi.fn(async () => ({
    allowed: true,
    reason: null,
    charges: [paymentQuote().charge],
  })),
}));

const sampleRows = [
  {
    backlinks: 14,
    dofollowBacklinks: 12,
    domain: "alpha.example",
    firstSeen: "2026-06-01",
    lostAt: null,
    rank: 82,
    referringPages: 5,
    spamScore: 3,
  },
  {
    backlinks: 30,
    dofollowBacklinks: 25,
    domain: "zeta.example",
    firstSeen: "2026-05-15",
    lostAt: null,
    rank: 64,
    referringPages: 9,
    spamScore: 1,
  },
];

async function confirmReviewModal() {
  const dialog = await screen.findByRole("dialog", { name: "Review cost" });
  const start = within(dialog).getByRole("button", { name: "Start" });
  await waitFor(() => expect(start).toBeEnabled());
  fireEvent.click(start);
}

describe("BacklinksReferringDomainsPanel", () => {
  it("renders prompt CTA above fallback aggregate content and loads domains on confirmation", async () => {
    const quote = paymentQuote();
    const action = vi.fn(async (raw: unknown) => {
      const input = raw as { estimateOnly?: boolean };
      if (input.estimateOnly) {
        return {
          cached: false,
          costCents: 2.76,
          estimate: true,
          estimatedCostCents: 2.76,
          ok: true,
          payment: quote,
          paymentOptions: [quote.option],
        };
      }
      return {
        cached: false,
        costCents: 2.76,
        fetchedAt: "2026-07-24T12:00:00.000Z",
        fetchedCount: 2,
        ok: true,
        payment: {
          actionId: "rd_1",
          charge: { ...quote.charge, certainty: "measured" as const },
          option: quote.option,
          quoteId: quote.id,
          state: "settled" as const,
        },
        provider: "dataforseo",
        rows: sampleRows,
        target: "acme.com",
        targetScope: "site" as const,
        totalCount: 150,
      };
    });
    const onSpend = vi.fn();

    render(
      <BacklinksReferringDomainsPanel
        fallback={<div>Fallback aggregate table</div>}
        includeSubdomains
        loadReferringDomainsAction={action as unknown as LoadReferringDomainsAction}
        onSpend={onSpend}
        projectId="prj_1"
        target="acme.com"
        targetScope="site"
        totalDomains={150}
      />,
    );

    expect(screen.getByText("Fallback aggregate table")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Load referring domains/i }));
    await confirmReviewModal();

    await waitFor(() => {
      expect(screen.getByText("alpha.example")).toBeInTheDocument();
    });
    expect(screen.getByText("zeta.example")).toBeInTheDocument();
    expect(onSpend).toHaveBeenCalledWith(2.76);
    expect(screen.getByRole("button", { name: /Load next 100 domains/i })).toBeInTheDocument();
  });

  it("filters and sorts loaded rows and loads the next page", async () => {
    const quote = paymentQuote();
    const action = vi.fn(async (raw: unknown) => {
      const input = raw as { estimateOnly?: boolean };
      if (input.estimateOnly) {
        return {
          cached: false,
          costCents: 2.76,
          estimate: true,
          estimatedCostCents: 2.76,
          ok: true,
          payment: quote,
          paymentOptions: [quote.option],
        };
      }
      return {
        cached: false,
        costCents: 2.76,
        fetchedAt: "2026-07-24T12:05:00.000Z",
        fetchedCount: 3,
        ok: true,
        provider: "dataforseo",
        rows: [
          ...sampleRows,
          {
            backlinks: 4,
            dofollowBacklinks: 4,
            domain: "beta.example",
            firstSeen: "2026-07-01",
            lostAt: null,
            rank: 55,
            referringPages: 2,
            spamScore: 0,
          },
        ],
        target: "acme.com",
        targetScope: "site" as const,
        totalCount: 150,
      };
    });

    render(
      <BacklinksReferringDomainsPanel
        includeSubdomains
        initialData={{
          fetchedAt: "2026-07-24T12:00:00.000Z",
          fetchedCount: 2,
          rows: sampleRows,
          totalCount: 150,
        }}
        loadReferringDomainsAction={action as unknown as LoadReferringDomainsAction}
        projectId="prj_1"
        target="acme.com"
        targetScope="site"
        totalDomains={150}
      />,
    );

    fireEvent.change(screen.getByLabelText("Filter referring domains"), {
      target: { value: "zeta" },
    });
    expect(screen.queryByText("alpha.example")).not.toBeInTheDocument();
    expect(screen.getByText("zeta.example")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter referring domains"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Backlinks$/i }));
    const cells = screen.getAllByRole("cell").map((cell) => cell.textContent);
    expect(cells[0]).toBe("zeta.example");

    fireEvent.click(screen.getByRole("button", { name: /Load next 100 domains/i }));
    await confirmReviewModal();
    await waitFor(() => {
      expect(screen.getByText("beta.example")).toBeInTheDocument();
    });
    expect(action).toHaveBeenCalledWith(expect.objectContaining({ offset: 2 }));
  });

  it("uses server nextOffset cursor when provided instead of deduplicated rows length", async () => {
    const quote = paymentQuote();
    const action = vi.fn(async (raw: unknown) => {
      const input = raw as { estimateOnly?: boolean };
      if (input.estimateOnly) {
        return {
          cached: false,
          costCents: 2.76,
          estimate: true,
          estimatedCostCents: 2.76,
          ok: true,
          payment: quote,
          paymentOptions: [quote.option],
        };
      }
      return {
        cached: false,
        costCents: 2.76,
        fetchedAt: "2026-07-24T12:10:00.000Z",
        fetchedCount: 2,
        hasMore: false,
        nextOffset: 200,
        ok: true,
        provider: "dataforseo",
        rows: sampleRows,
        target: "acme.com",
        targetScope: "site" as const,
        totalCount: 200,
      };
    });

    render(
      <BacklinksReferringDomainsPanel
        includeSubdomains
        initialData={{
          fetchedAt: "2026-07-24T12:00:00.000Z",
          fetchedCount: 2,
          hasMore: true,
          nextOffset: 100,
          rows: sampleRows,
          totalCount: 200,
        }}
        loadReferringDomainsAction={action as unknown as LoadReferringDomainsAction}
        projectId="prj_1"
        target="acme.com"
        targetScope="site"
        totalDomains={200}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Load next 100 domains/i }));
    await confirmReviewModal();
    await waitFor(() => {
      expect(action).toHaveBeenCalledWith(expect.objectContaining({ offset: 100 }));
    });
    expect(
      screen.queryByRole("button", { name: /Load next 100 domains/i }),
    ).not.toBeInTheDocument();
  });

  it("renders cached empty state with Refresh and locks controls on unresolved payment", async () => {
    const quote = paymentQuote();
    const failingAction = vi.fn(async (raw: unknown) => {
      const input = raw as { estimateOnly?: boolean };
      if (input.estimateOnly) {
        return {
          cached: false,
          costCents: 2.76,
          estimate: true,
          estimatedCostCents: 2.76,
          ok: true,
          payment: quote,
          paymentOptions: [quote.option],
        };
      }
      return {
        ok: false,
        reason: "provider_error",
        payment: {
          actionId: "rd_err",
          charge: quote.charge,
          option: quote.option,
          quoteId: quote.id,
          state: "unknown" as const,
        },
      };
    });

    render(
      <BacklinksReferringDomainsPanel
        includeSubdomains
        initialData={{
          fetchedAt: "2026-07-24T12:00:00.000Z",
          fetchedCount: 0,
          hasMore: false,
          nextOffset: 0,
          rows: [],
          totalCount: 0,
        }}
        loadReferringDomainsAction={failingAction as unknown as LoadReferringDomainsAction}
        projectId="prj_1"
        target="acme.com"
        targetScope="site"
        totalDomains={0}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Load referring domains/i }),
    ).not.toBeInTheDocument();
    const refreshButton = screen.getByRole("button", { name: /Refresh/i });
    fireEvent.click(refreshButton);
    await confirmReviewModal();

    await waitFor(() => {
      expect(screen.getByRole("status")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Refresh/i })).toBeDisabled();
  });

  it("retains the payment receipt when parent updates initialData onLoaded for the same snapshot", async () => {
    const quote = paymentQuote();
    const action = vi.fn(async (raw: unknown) => {
      const input = raw as { estimateOnly?: boolean };
      if (input.estimateOnly) {
        return {
          cached: false,
          costCents: 2.76,
          estimate: true,
          estimatedCostCents: 2.76,
          ok: true,
          payment: quote,
          paymentOptions: [quote.option],
        };
      }
      return {
        cached: false,
        costCents: 2.76,
        fetchedAt: "2026-07-24T12:00:00.000Z",
        fetchedCount: 2,
        ok: true,
        payment: {
          actionId: "rd_keep",
          charge: { ...quote.charge, certainty: "measured" as const },
          option: quote.option,
          quoteId: quote.id,
          state: "settled" as const,
        },
        provider: "dataforseo",
        rows: sampleRows,
        target: "acme.com",
        targetScope: "site" as const,
        totalCount: 150,
      };
    });

    function StatefulHost() {
      const [loadedData, setLoadedData] = useState<ReferringDomainsPageData | null>(null);
      return (
        <BacklinksReferringDomainsPanel
          includeSubdomains
          initialData={loadedData}
          loadReferringDomainsAction={action as unknown as LoadReferringDomainsAction}
          onLoaded={(next) => setLoadedData({ ...next, rows: [...next.rows] })}
          projectId="prj_1"
          snapshotRef="snap_1"
          target="acme.com"
          targetScope="site"
          totalDomains={150}
        />
      );
    }

    render(<StatefulHost />);
    fireEvent.click(screen.getByRole("button", { name: /Load referring domains/i }));
    await confirmReviewModal();

    expect(await screen.findByText("alpha.example")).toBeInTheDocument();
    expect(screen.getByText("On your Example provider key")).toBeInTheDocument();
    expect(screen.getByText("4 tokens")).toBeInTheDocument();
  });

  it("updates the displayed count to match the search filter for single and zero matches", () => {
    render(
      <BacklinksReferringDomainsPanel
        includeSubdomains
        initialData={{
          fetchedAt: "2026-07-24T12:00:00.000Z",
          fetchedCount: 2,
          hasMore: false,
          nextOffset: 2,
          rows: sampleRows,
          totalCount: 150,
        }}
        projectId="prj_1"
        target="acme.com"
        targetScope="site"
        totalDomains={150}
      />,
    );

    expect(screen.getByText("Showing 2 of 150 referring domains")).toBeInTheDocument();
    const search = screen.getByRole("searchbox", { name: "Filter referring domains" });

    fireEvent.change(search, { target: { value: "alpha" } });
    expect(screen.getByText("Showing 1 of 150 referring domains")).toBeInTheDocument();
    expect(screen.getByText("alpha.example")).toBeInTheDocument();
    expect(screen.queryByText("zeta.example")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "no-match-domain" } });
    expect(screen.getAllByText("Showing 0 of 150 referring domains")).toHaveLength(2);
    expect(screen.queryByText("alpha.example")).not.toBeInTheDocument();
  });
});
