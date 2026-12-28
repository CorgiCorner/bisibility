import type { SourceConfiguration } from "@/lib/ai-tracking/contract";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ prices: {} as Record<string, number>, prompts: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { aiPrompt: { findMany: state.prompts } } }));
vi.mock("@/lib/ai-tracking/stores/runs", () => ({ planTrackingRun: vi.fn() }));
vi.mock("@/lib/provider-lookups/paid-call-budget", () => ({ preflightProviderBudget: vi.fn() }));
vi.mock("@/lib/providers/crypto", () => ({ getPurposeSecretKeys: () => [Buffer.alloc(32, 7)] }));
vi.mock("@/lib/ai-tracking/providers/capabilities", () => ({
  TRACKING_CAPABILITY_VERSION: "fixture",
  validateTrackingRequest: vi.fn(),
}));
vi.mock("./actor", () => ({ reauthorizeTrackingActor: vi.fn() }));
vi.mock("./context", () => ({
  trackingAdmissionContext: async () => ({
    project: { id: "project", ownerId: "owner" },
    connection: {
      id: "connection",
      publicId: "conn_aaaaaaaaaaaaaaaaaaaaaaaa",
      provider: "dataforseo",
      credentialSource: "own",
      credentialsEncrypted: "fictional-cipher",
    },
    credentialVersion: "credential",
    budgetRevision: "budget",
  }),
}));
vi.mock("./pricing", () => ({
  TRACKING_PRICE_CHECKED_AT: "fixture",
  trackingModelForecast: async (_configuration: unknown, prompt: string) => state.prices[prompt],
}));

import { approveTrackingConfiguration, previewTrackingRun } from "./launch";

const configuration: SourceConfiguration = {
  provider: "dataforseo",
  endpoint: "ai_optimization/chat_gpt/llm_responses/task_post",
  engine: "chat_gpt",
  source: "model_api",
  model: "gpt-model",
  parameters: { max_output_tokens: 1024 },
};
const prompts = ["a", "b", "c"].map((text) => ({
  id: text,
  revisions: [{ id: `revision-${text}`, text, textHash: text }],
}));
const recurring = {
  paymentScope: "recurring" as const,
  paymentRecurrence: { cron: "0 7 * * *", timezone: "UTC" },
};
beforeEach(() => {
  state.prices = { a: 0.3, b: 0.2, c: 0.1 };
  state.prompts.mockResolvedValue(prompts);
});

async function reviewed(scope: typeof recurring | { paymentScope: "manual" }) {
  const request = {
    ...scope,
    promptIds: ["a", "b", "c"],
    configurations: [configuration],
    actorId: "actor",
    entrySource: "app" as const,
  };
  const preview = await previewTrackingRun("project", request);
  return () =>
    approveTrackingConfiguration("project", {
      ...request,
      credentialConnectionId: "connection",
      credentialVersion: preview.credentialVersion,
      budgetRevision: preview.budgetRevision,
      consentRevision: preview.consentRevision,
      acceptedPayment: { quoteToken: preview.payment?.quoteToken ?? "" },
      requirePayment: true,
      consent: true,
      idempotencyKey: "first",
      origin: "manual",
      deadline: "2027-01-01T00:00:00.000Z",
    });
}

it.each([
  ["a manual run", { paymentScope: "manual" as const }],
  ["a schedule", recurring],
])("refuses the quote of %s after its estimate rose", async (_name, scope) => {
  const approve = await reviewed(scope);
  expect((await approve()).paymentConsent).toBeDefined();
  state.prices.b = 0.25;
  await expect(approve()).rejects.toThrow("payment_quote_changed");
  state.prices.b = 0.15;
  expect((await approve()).paymentConsent).toBeDefined();
});

it("accepts unchanged prices when the prompts load in another order", async () => {
  const approve = await reviewed({ paymentScope: "manual" });
  state.prompts.mockResolvedValue([...prompts].reverse());
  expect((await approve()).paymentConsent).toBeDefined();
});
