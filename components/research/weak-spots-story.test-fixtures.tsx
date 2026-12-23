import { paymentQuote } from "@/components/action-payment/payment-test-fixture";
import { SessionSpendProvider } from "@/components/cost-estimate/SessionSpendProvider";
import { DateDisplayProvider } from "@/components/dates/DateFormatProvider";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { mergeMessageCatalogs } from "@/i18n/catalog-contract";
import { researchFeatureTestMessages } from "@/i18n/test-support/feature-test-messages";
import type { FindKeywordWeakSpotsAction } from "@/lib/actions/keyword-weak-spots";
import type { KeywordResearchRow } from "@/lib/keyword-research/types";
import deCost from "@/messages/core/de/project-cost-estimate.json";
import deMarkets from "@/messages/core/de/project-markets.json";
import deTracker from "@/messages/core/de/project-rank-tracker.json";
import deImport from "@/messages/core/de/project-rank-tracker-keyword-import.json";
import deResearch from "@/messages/core/de/project-research.json";
import deHistory from "@/messages/core/de/research-history.json";
import deShared from "@/messages/core/de/shared.json";
import plCost from "@/messages/core/pl/project-cost-estimate.json";
import plMarkets from "@/messages/core/pl/project-markets.json";
import plTracker from "@/messages/core/pl/project-rank-tracker.json";
import plImport from "@/messages/core/pl/project-rank-tracker-keyword-import.json";
import plResearch from "@/messages/core/pl/project-research.json";
import plHistory from "@/messages/core/pl/research-history.json";
import plShared from "@/messages/core/pl/shared.json";
import { makeCostContext } from "@/tests/factories/cost-context";
import { ResearchActiveResults } from "./ResearchActiveResults";
import type { ResearchTab, ResearchWorkspaceProps } from "./research-workspace-model";
import { weakSpotResults, weakSpotRow, weakSpotStrengths } from "./weak-spots.test-fixtures";

const usd = { code: "USD", kind: "currency" } as const;
const messages = {
  de: mergeMessageCatalogs(
    deShared,
    deResearch,
    deTracker,
    deImport,
    deMarkets,
    deCost,
    deHistory,
  ) as unknown as typeof researchFeatureTestMessages,
  en: researchFeatureTestMessages,
  pl: mergeMessageCatalogs(
    plShared,
    plResearch,
    plTracker,
    plImport,
    plMarkets,
    plCost,
    plHistory,
  ) as unknown as typeof researchFeatureTestMessages,
};
const curve = [1, 0.96, 0.9, 0.94, 0.86, 0.8, 0.84, 0.78, 0.8, 0.74, 0.7, 0.72];

function trend(volume: number): KeywordResearchRow["monthlyTrend"] {
  return curve.map((factor, index) => {
    const date = new Date(Date.UTC(2026, 10 - index, 1));
    return {
      month: date.getUTCMonth() + 1,
      searchVolume: Math.round(volume * factor),
      year: date.getUTCFullYear(),
    };
  });
}

export type WeakSpotsStoryState = "checked" | "unchecked";
const phrases = [
  ["mortgage calculator", 9900, 38, "transactional", weakSpotStrengths.easy],
  ["private loan", 5400, 29, "transactional", weakSpotStrengths.few],
  ["fixed rate home loan from a bank", 1600, 44, "commercial", weakSpotStrengths.hard],
  ["refinance a home loan at the same bank", 320, null, "informational", weakSpotStrengths.unknown],
  ["how much can I borrow", 90, 12, "informational", undefined],
  ["home loan rates", 70, 57, "commercial", undefined],
] as const;

function storyRows(state: WeakSpotsStoryState): KeywordResearchRow[] {
  return phrases.map(([keyword, searchVolume, difficulty, intent, serpStrength], index) =>
    weakSpotRow(keyword, {
      alreadyTracked: index === 5,
      difficulty,
      intent,
      monthlyTrend: trend(searchVolume),
      searchVolume,
      ...(state === "unchecked" ? {} : { serpStrength }),
    }),
  );
}

const context: ResearchWorkspaceProps["context"] = {
  connections: [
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
  project: { domain: "example.com", id: "prj_story", name: "Example" },
};

function storyAction(run: "fails" | "partial" | "pending" | "succeeds") {
  const action: FindKeywordWeakSpotsAction = async ({ estimateOnly, keywords }) => {
    if (estimateOnly) {
      const quote = paymentQuote({
        charge: { certainty: "estimate", unit: usd, value: "0.04" },
        option: {
          ...paymentQuote().option,
          payableUnit: usd,
          providerId: "dataforseo",
          providerLabel: "DataForSEO",
        },
      });
      return {
        cachedCount: 0,
        checkCount: keywords.length,
        costCents: 4,
        estimate: true,
        ok: true,
        payment: quote,
        paymentOptions: [quote.option],
        provider: "DataForSEO",
      };
    }
    if (run === "pending") return new Promise(() => undefined);
    if (run === "fails") return { ok: false, reason: "budget_exhausted" };
    const rows = weakSpotResults(keywords);
    const failed = run === "partial" ? 1 : 0;
    return {
      cachedCount: 0,
      checkedCount: rows.length - failed,
      costCents: 4,
      failedCount: failed,
      ok: true,
      provider: "DataForSEO",
      ranksUnavailable: run === "partial",
      rows: rows.map((row, index) => (index < failed ? { ...row, serpStrength: null } : row)),
    };
  };
  return action;
}

/** The real results view, hook and payment dialog over a fictional provider. */
export function WeakSpotsStory({
  locale = "en",
  run = "succeeds",
  state = "unchecked",
}: Readonly<{
  locale?: keyof typeof messages;
  run?: Parameters<typeof storyAction>[0];
  state?: WeakSpotsStoryState;
}>) {
  const tab: ResearchTab = {
    id: "story",
    includeClickstream: false,
    mode: "auto",
    outcome: {
      cached: true,
      cachedUntil: "2099-01-01T00:00:00.000Z",
      connections: context.connections,
      costCents: 0,
      fetchedAt: "2026-12-07T18:00:00.000Z",
      ok: true,
      provider: "DataForSEO",
      rows: storyRows(state),
      sources: [{ cached: true, costCents: 0, returned: 6, source: "idea", status: "ok" }],
    },
    requestedLimit: 100,
    scope: context.defaultScope,
    seed: "home loan",
  };
  return (
    <FeatureMessagesProvider locale={locale} messages={messages[locale]} timeZone="UTC">
      <DateDisplayProvider>
        <SessionSpendProvider>
          <ResearchActiveResults
            activeTab={tab}
            assessPaymentsAction={async () => ({
              allowed: true,
              charges: [{ certainty: "estimate", unit: usd, value: "0.04" }],
              reason: null,
            })}
            connectionId={context.connections[0]?.id ?? ""}
            context={context}
            costContext={makeCostContext({ projectName: "Example" })}
            findWeakSpotsAction={storyAction(run)}
            onAdd={() => undefined}
            onSave={() => undefined}
            researching={false}
          />
        </SessionSpendProvider>
      </DateDisplayProvider>
    </FeatureMessagesProvider>
  );
}
