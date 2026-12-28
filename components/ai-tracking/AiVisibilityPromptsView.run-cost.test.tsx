import { DateDisplayProvider } from "@/components/dates/DateFormatProvider";
import { renderWithFeatureMessages } from "@/i18n/test-support/render-with-feature-messages";
import { trackingModelForecast } from "@/lib/ai-tracking/admission/pricing";
import type { SourceConfiguration } from "@/lib/ai-tracking/contract";
import { trackingEnginePriceCard } from "@/lib/ai-tracking/tracking-engine-prices";
import { aiScheduleCost } from "@/lib/schedules/list-pricing";
import tracking from "@/messages/core/en/project-ai-tracking.json";
import shared from "@/messages/core/en/shared.json";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiVisibilityPromptsView } from "./AiVisibilityPromptsView";
import { promptsFilters, promptsModel, promptsOwn, promptsRows } from "./prompts-fixtures";

const configuration: SourceConfiguration = {
  provider: "dataforseo",
  source: "consumer_scrape",
  engine: "chat_gpt",
  endpoint: "ai_optimization/chat_gpt/llm_scraper/task_post",
  model: null,
  parameters: { language_code: "en", location_name: "United States" },
};
const PROMPTS = 14;

/** Admission adds this forecast to estimatedCostCents, and the preview divides that by 100. */
async function previewUsd(prompts: number) {
  return (
    ((await trackingModelForecast(configuration, "Question", Date.now() + 10_000)) * prompts) / 100
  );
}
afterEach(cleanup);

it("shows the run price that the paid preview quotes", async () => {
  const usd = await previewUsd(PROMPTS);
  expect(usd).toBeCloseTo(0.0168, 10);
  const model = promptsModel();
  renderWithFeatureMessages(
    <DateDisplayProvider>
      <AiVisibilityPromptsView
        activePromptCount={PROMPTS}
        addHref="/add"
        canWrite
        domain={promptsOwn.domain}
        enginePrices={trackingEnginePriceCard()}
        engines={model.engines}
        entities={[promptsOwn]}
        error={null}
        filters={promptsFilters}
        historyHref="/history"
        markets={[]}
        now={model.now}
        onAssignTopic={vi.fn()}
        onBulk={vi.fn()}
        onFilter={vi.fn()}
        onOpenEvidence={vi.fn()}
        onPromptAction={vi.fn()}
        onRunPrompt={vi.fn()}
        onSelect={vi.fn()}
        onSelectionChange={vi.fn()}
        panel={null}
        pending={false}
        projectId="prj_example"
        rows={promptsRows()}
        runHref="/run"
        selectedId={null}
        selection={new Set<string>()}
        topics={[]}
        truncated={false}
      />
    </DateDisplayProvider>,
    { messages: { ...shared, ...tracking }, timeZone: "UTC" },
  );
  expect(screen.getByRole("link", { name: /^Run now/ })).toHaveTextContent("Run now · ~$0.0168");
});

it("prices a schedule from the same per-prompt cents as the paid preview", async () => {
  const schedule = {
    configurations: [configuration],
    cron: "0 8 1 * *",
    timezone: "UTC",
  } as unknown as Parameters<typeof aiScheduleCost>[0];
  const monthlyCents = aiScheduleCost(schedule, Array(PROMPTS).fill("Question"), new Date());
  expect(monthlyCents).toBeCloseTo((await previewUsd(PROMPTS)) * 100, 6);
});
