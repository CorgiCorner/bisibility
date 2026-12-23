import { paymentQuote } from "@/components/action-payment/payment-test-fixture";
import {
  SessionSpendProvider,
  useSessionSpend,
} from "@/components/cost-estimate/SessionSpendProvider";
import { renderWithResearchMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type {
  FindKeywordWeakSpotsAction,
  FindKeywordWeakSpotsActionInput,
} from "@/lib/actions/keyword-weak-spots";
import type { KeywordWeakSpotsOutcome } from "@/lib/keyword-research/weak-spots";
import { stubElementSize } from "@/tests/element-size";
import { makeCostContext } from "@/tests/factories/cost-context";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResearchActiveResults } from "./ResearchActiveResults";
import { ResearchResults } from "./ResearchResults";
import type { ResearchTab } from "./research-workspace-model";
import { weakSpotRow, weakSpotStrengths } from "./weak-spots.test-fixtures";

const context: ComponentProps<typeof ResearchActiveResults>["context"] = {
  connections: [
    { id: "conn_b00000000000000000000000", label: "Other", provider: "other" },
    { id: "conn_a00000000000000000000000", label: "DataForSEO", provider: "dataforseo" },
  ],
  defaultDevice: "desktop",
  defaultScope: {
    countryCode: "US",
    countryName: "United States",
    languageCode: "en",
    languageLabel: "English",
    providerLocationCode: 2840,
    researchAvailable: true,
  },
  project: { domain: "example.com", id: "prj_1", name: "Example" },
};

function tab(id: string, keywords: string[]): ResearchTab {
  return {
    id,
    includeClickstream: false,
    mode: "auto",
    outcome: {
      cached: true,
      cachedUntil: "2099-01-01T00:00:00.000Z",
      connections: [],
      costCents: 0,
      fetchedAt: "2026-12-07T18:00:00.000Z",
      ok: true,
      provider: "DataForSEO",
      rows: keywords.map((keyword) => weakSpotRow(keyword)),
      sources: [],
    },
    requestedLimit: 100,
    scope: context.defaultScope,
    seed: id,
  };
}

const firstTab = tab("first", ["home loan", "private loan"]);
const estimate: KeywordWeakSpotsOutcome = {
  cachedCount: 0,
  checkCount: 1,
  costCents: 4,
  estimate: true,
  ok: true,
  payment: paymentQuote(),
  paymentOptions: [],
  provider: "DataForSEO",
};
const checked: KeywordWeakSpotsOutcome = {
  cachedCount: 0,
  checkedCount: 1,
  costCents: 4,
  failedCount: 0,
  ok: true,
  provider: "DataForSEO",
  ranksUnavailable: false,
  rows: [{ keyword: "home loan", serpStrength: weakSpotStrengths.easy }],
};

function Spend() {
  return <output aria-label="spend">{useSessionSpend().sessionCents}</output>;
}

function renderResults(run: () => Promise<KeywordWeakSpotsOutcome>, priced = estimate) {
  const action = vi.fn<FindKeywordWeakSpotsAction>(async (input) =>
    input.estimateOnly ? priced : run(),
  );
  const view = (activeTab: ResearchTab) => (
    <SessionSpendProvider>
      <Spend />
      <ResearchActiveResults
        activeTab={activeTab}
        assessPaymentsAction={async () => ({
          allowed: true,
          charges: [paymentQuote().charge],
          reason: null,
        })}
        connectionId="conn_b00000000000000000000000"
        context={context}
        costContext={makeCostContext()}
        findWeakSpotsAction={action}
        onAdd={vi.fn()}
        onSave={vi.fn()}
        researching={false}
      />
    </SessionSpendProvider>
  );
  const { rerender } = render(view(firstTab));
  return { action, showTab: (next: ResearchTab) => rerender(view(next)) };
}

const row = (name: RegExp) => screen.getByRole("row", { name });

async function openReview() {
  fireEvent.click(row(/home loan/));
  fireEvent.click(screen.getByRole("button", { name: "Check this keyword" }));
  return screen.findByRole("dialog");
}

async function confirmReview() {
  const dialog = await openReview();
  const confirm = within(dialog).getByRole("button", { name: "Check" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
}

describe("ResearchActiveResults weak spots", () => {
  beforeEach(() => {
    stubElementSize({ height: 620 });
  });

  it("prices first, runs only after confirmation and keeps results across tabs", async () => {
    const { action, showTab } = renderResults(async () => checked);
    const dialog = await openReview();
    expect(dialog).toHaveTextContent("Google results and domain strength for 1 keyword");
    const confirm = within(dialog).getByRole("button", { name: "Check" });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("spend")).toHaveTextContent("0");

    fireEvent.click(confirm);
    await waitFor(() => expect(row(/home loan/)).toHaveTextContent("5 weak"));
    const paid = action.mock.calls[1]?.[0] as FindKeywordWeakSpotsActionInput;
    expect(paid).toEqual({
      acceptedPayment: { quoteToken: "accepted-quote-1" },
      connectionId: "conn_a00000000000000000000000",
      estimateOnly: false,
      keywords: ["home loan"],
      locationKey: "US",
      paymentOptionId: "route-1",
      projectId: "prj_1",
    });
    expect(screen.getByLabelText("spend")).toHaveTextContent("4");
    expect(row(/private loan/)).toHaveTextContent("Not checked");

    showTab(tab("second", ["other phrase"]));
    expect(row(/other phrase/)).toHaveTextContent("Not checked");
    showTab(firstTab);
    expect(row(/home loan/)).toHaveTextContent("5 weak");
  });

  it("spends nothing when the review is cancelled", async () => {
    const { action } = renderResults(async () => checked);
    const dialog = await openReview();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Check this keyword" })).toBeEnabled();
  });

  it("marks only the running keyword and announces the run", async () => {
    let finish: (value: KeywordWeakSpotsOutcome) => void = () => undefined;
    renderResults(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await confirmReview();
    await waitFor(() => expect(row(/home loan/)).toHaveTextContent("Checking weak spots"));
    expect(row(/private loan/)).toHaveTextContent("Not checked");
    expect(
      screen.getAllByRole("status").some((item) => item.textContent === "Checking weak spots"),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Check this keyword" })).toBeDisabled();
    finish(checked);
    await waitFor(() => expect(row(/home loan/)).toHaveTextContent("5 weak"));
  });

  it("explains why a check cannot be priced instead of an empty price dialog", async () => {
    renderResults(async () => checked, { ok: false, reason: "no_source" });
    fireEvent.click(row(/home loan/));
    fireEvent.click(screen.getByRole("button", { name: "Check this keyword" }));
    const notice = await screen.findByTestId("weak-spots-notice");
    expect(notice).toHaveTextContent("Choose a supported data source");
    expect(within(notice).getByRole("link")).toHaveAttribute("href", "/app/prj_1/providers");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reports failed keywords and missing ranks without a claim about charges", async () => {
    renderResults(async () => ({
      ...checked,
      checkedCount: 0,
      failedCount: 1,
      ranksUnavailable: true,
      rows: [{ keyword: "home loan", serpStrength: null }],
    }));
    await confirmReview();
    const notice = await screen.findByTestId("weak-spots-notice");
    expect(notice).toHaveTextContent("1 of 1 keyword could not be checked. You can try again.");
    expect(notice).toHaveTextContent("DataForSEO did not return domain strength");
    expect(notice.textContent).not.toMatch(/charged/);
    expect(row(/home loan/)).toHaveTextContent("Not checked");
  });

  it("counts what a failed run already spent", async () => {
    renderResults(async () => ({ costCents: 2, ok: false, reason: "provider_error" }));
    await confirmReview();
    await screen.findByTestId("weak-spots-notice");
    expect(screen.getByLabelText("spend")).toHaveTextContent("2");
  });

  it("says the charge is not confirmed when the request itself breaks", async () => {
    renderResults(async () => {
      throw new Error("network");
    });
    await confirmReview();
    expect(await screen.findByTestId("weak-spots-notice")).toHaveTextContent(
      "Charge not confirmed",
    );
    expect(screen.getByLabelText("spend")).toHaveTextContent("0");
  });
});

it("shows stored weak spots on read-only results without any paid check", () => {
  const { outcome } = firstTab;
  if (!outcome.ok) throw new Error("Expected stored results.");
  render(
    <ResearchResults
      costContext={makeCostContext()}
      defaultTracking={{
        device: "desktop",
        location: {
          canonicalKey: "US",
          countryCode: "US",
          displayName: "United States",
          kind: "country",
        },
        scheduleFrequency: "project_default",
      }}
      readOnly
      requestedLimit={100}
      result={{
        ...outcome,
        rows: [weakSpotRow("home loan", { serpStrength: weakSpotStrengths.easy })],
      }}
      seed="home loan"
      weakSpots={{
        busy: false,
        check: vi.fn(),
        dismissNotice: vi.fn(),
        notice: null,
        running: null,
      }}
    />,
  );
  fireEvent.click(row(/home loan/));
  expect(row(/home loan/)).toHaveTextContent("5 weak");
  expect(screen.getAllByRole("listitem")).toHaveLength(10);
  expect(
    screen.queryByRole("button", { name: /Refresh now|Check this keyword|Find weak spots/ }),
  ).not.toBeInTheDocument();
});
