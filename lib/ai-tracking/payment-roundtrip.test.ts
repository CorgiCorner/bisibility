import { sealActionPaymentConsent } from "@/lib/action-payment/durable-consent";
import { paymentFingerprint } from "@/lib/action-payment/token";
import {
  assertAiPaymentDefinition,
  bindAiPaymentExecution,
  bindAiPaymentSchedule,
  readAiPaymentConsent,
} from "@/lib/ai-research/payment";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PlanTrackingRunInput, SourceConfiguration } from "./contract";
import { assertTrackingPayment, trackingPaymentDefinition, trackingPaymentQuote } from "./payment";
import { sourceConfigurationSchema } from "./schema";
import type { SuggestionGenerationPreview } from "./suggestions/generation-schema";
import { suggestionPaymentDefinition, suggestionPaymentQuote } from "./suggestions/payment";

/** Launch payloads, schedules and generation previews live in jsonb, which owns its key order. */
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.waitReady;
});
afterAll(() => db.close());

async function throughJsonb<T>(value: T): Promise<T> {
  const { rows } = await db.query<{ value: T }>("SELECT $1::jsonb AS value", [
    JSON.stringify(value),
  ]);
  return rows[0].value;
}

const configuration: SourceConfiguration = {
  provider: "dataforseo",
  source: "consumer_scrape",
  engine: "chat_gpt",
  endpoint: "ai_optimization/chat_gpt/llm_scraper/task_post",
  model: null,
  parameters: { language_code: "en", location_name: "United States" },
};
const context = {
  project: { id: "project", ownerId: "owner", writeMode: "active" },
  connection: {
    id: "connection",
    publicId: "conn_aaaaaaaaaaaaaaaaaaaaaaaa",
    provider: "dataforseo",
    credentialSource: "own",
    credentialsEncrypted: "fictional-cipher",
  },
} as unknown as Parameters<typeof trackingPaymentQuote>[0];

function plan(overrides: Partial<PlanTrackingRunInput> = {}): PlanTrackingRunInput {
  return {
    actorId: "actor",
    idempotencyKey: "first",
    promptIds: ["prompt"],
    configurations: [configuration],
    credentialConnectionId: "connection",
    credentialVersion: "credential",
    budgetRevision: "budget",
    consentRevision: "consent",
    origin: "manual",
    entrySource: "app",
    deadline: "2027-01-01T00:00:00.000Z",
    paymentScope: "manual",
    ...overrides,
  };
}
function accept(input: PlanTrackingRunInput) {
  const quote = trackingPaymentQuote(context, input, 0.12);
  return quote.accept({ quoteToken: quote.payment.quoteToken }, true);
}
function manualRun(input = plan()): PlanTrackingRunInput {
  return { ...input, paymentConsent: bindAiPaymentExecution(accept(input), "run") };
}

describe("accepted tracking payment after storage", () => {
  it("admits a manual run whose launch payload was read back from jsonb", async () => {
    const run = manualRun();
    expect(() => assertTrackingPayment("project", run, "run")).not.toThrow();
    const stored = await throughJsonb(run);
    expect(stored).toEqual(run);
    expect(Object.keys(stored.configurations[0])).not.toEqual(Object.keys(configuration));
    expect(() => assertTrackingPayment("project", stored, "run")).not.toThrow();
  });

  it("admits a run whose prompt was listed twice in the review", async () => {
    const run = manualRun(plan({ promptIds: ["prompt", "prompt"] }));
    const stored = await throughJsonb({ ...run, promptIds: ["prompt"] });
    expect(() => assertTrackingPayment("project", stored, "run")).not.toThrow();
  });

  it("admits a due schedule whose configuration was read back from jsonb", async () => {
    const recurring = plan({
      origin: "scheduled",
      paymentScope: "recurring",
      paymentRecurrence: { cron: "0 7 * * *", timezone: "UTC" },
      scheduleId: "schedule",
      plannedAt: "2026-10-10T07:00:00.000Z",
    });
    const due = {
      ...recurring,
      paymentConsent: bindAiPaymentSchedule(accept(recurring), "schedule"),
    };
    expect(() => assertTrackingPayment("project", due)).not.toThrow();
    const stored = await throughJsonb(due);
    expect(() => assertTrackingPayment("project", stored)).not.toThrow();
  });

  it.each<[string, SourceConfiguration]>([
    ["scraper", configuration],
    [
      "scraper with the location first",
      {
        ...configuration,
        parameters: { location_name: "United States", language_code: "en" },
      },
    ],
    [
      "model API",
      {
        ...configuration,
        source: "model_api",
        endpoint: "ai_optimization/chat_gpt/llm_responses/task_post",
        model: "gpt-4.1-mini",
        parameters: {
          max_output_tokens: 1024,
          web_search: false,
          cost_policy: "provider_actual_cost",
          actual_cost_acknowledgement: "non_guaranteed_estimate_v1",
          estimated_cost_limit_cents: 100,
        },
      },
    ],
  ])("admits a %s schedule accepted by a release that hashed key order", async (_name, built) => {
    // The order a plan had after schema parsing, before jsonb reordered it.
    const parsed = sourceConfigurationSchema.parse(built);
    const recurring = plan({
      configurations: [parsed],
      origin: "scheduled",
      paymentScope: "recurring",
      paymentRecurrence: { cron: "0 7 * * *", timezone: "UTC" },
      scheduleId: "schedule",
      plannedAt: "2026-10-10T07:00:00.000Z",
    });
    const accepted = readAiPaymentConsent(accept(recurring));
    const legacy = sealActionPaymentConsent({
      ...accepted,
      definition: paymentFingerprint([
        "ai_tracking",
        "advisory",
        "recurring",
        trackingPaymentDefinition(recurring),
      ]),
      recurringScheduleId: "schedule",
    });
    const stored = await throughJsonb({ ...recurring, paymentConsent: legacy });
    expect(() => assertTrackingPayment("project", stored)).not.toThrow();
    const changed = { ...stored.configurations[0], model: "other" };
    expect(() =>
      assertTrackingPayment("project", { ...stored, configurations: [changed] }),
    ).toThrow("payment_quote_changed");
  });

  it("accepts a quote when the client returns the same configuration in another key order", () => {
    const quote = trackingPaymentQuote(context, plan(), 0.12);
    const reordered = plan({
      configurations: [
        {
          ...configuration,
          parameters: { location_name: "United States", language_code: "en" },
        },
      ],
    });
    expect(() =>
      trackingPaymentQuote(context, reordered, 0.12).accept(
        { quoteToken: quote.payment.quoteToken },
        true,
      ),
    ).not.toThrow();
  });

  it("admits a suggestion generation whose preview was read back from jsonb", async () => {
    const preview = {
      configuration: {
        provider: "dataforseo",
        engine: "chat_gpt",
        model: "gpt-4.1-mini",
        languageCode: "en",
        maxOutputTokens: 512,
        advisoryCostLimitCents: 100,
      },
      snapshotHash: "a".repeat(64),
      credentialVersion: "credential",
      budgetRevision: "budget",
      consentRevision: "consent",
      estimatedCostCents: 1,
    } as unknown as SuggestionGenerationPreview;
    const quote = suggestionPaymentQuote(
      { projectId: "project", actorId: "actor", origin: { source: "app" } } as never,
      { source: context, preview } as never,
    );
    const consent = bindAiPaymentExecution(
      quote.accept({ quoteToken: quote.payment.quoteToken }, true),
      "generation",
    );
    const assertGeneration = (value: SuggestionGenerationPreview) =>
      assertAiPaymentDefinition(consent, {
        projectId: "project",
        actorId: "actor",
        feature: "ai_tracking",
        scope: "manual",
        definition: suggestionPaymentDefinition(value),
        executionId: "generation",
      });
    expect(() => assertGeneration(preview)).not.toThrow();
    const stored = await throughJsonb(preview);
    expect(() => assertGeneration(stored)).not.toThrow();
  });

  it.each<[string, (run: PlanTrackingRunInput) => PlanTrackingRunInput]>([
    ["prompt", (run) => ({ ...run, promptIds: ["other"] })],
    ["budget revision", (run) => ({ ...run, budgetRevision: "other" })],
    [
      "parameter value",
      (run) => ({
        ...run,
        configurations: [
          { ...configuration, parameters: { language_code: "de", location_name: "United States" } },
        ],
      }),
    ],
    [
      "null parameter in place of a missing one",
      (run) => ({
        ...run,
        configurations: [
          { ...configuration, parameters: { ...configuration.parameters, device: null } },
        ],
      }),
    ],
  ])("still refuses a changed %s", (_name, change) => {
    expect(() => assertTrackingPayment("project", change(manualRun()), "run")).toThrow(
      "payment_quote_changed",
    );
  });
});
