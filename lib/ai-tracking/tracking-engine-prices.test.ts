import { TRACKING_PRICE_CHECKED_AT } from "@/lib/ai-tracking/admission/pricing";
import { describe, expect, it } from "vitest";
import {
  defaultPromptRunEstimateUsd,
  trackingEngineEstimateUsd,
  trackingEnginePriceCard,
  trackingSelectionEstimateUsd,
} from "./tracking-engine-prices";
import {
  defaultPromptRunEstimateFromCard,
  trackingSelectionEstimateFromCard,
} from "./tracking-engines";

const fresh = Date.parse(TRACKING_PRICE_CHECKED_AT);
const later = Date.parse("2027-06-01T00:00:00.000Z");

describe("tracking engine prices", () => {
  it("prices the local bound at any date and hides an unsupported one", () => {
    expect(trackingEngineEstimateUsd("gemini", fresh)).toBe(0.0012);
    expect(trackingEngineEstimateUsd("google", fresh)).toBe(0.0012);
    expect(trackingEngineEstimateUsd("perplexity", fresh)).toBeNull();
    expect(trackingEngineEstimateUsd("claude", fresh)).toBeNull();
    expect(trackingEngineEstimateUsd("chat_gpt", later)).toBe(0.0012);
    expect(trackingSelectionEstimateUsd(["chat_gpt", "gemini"], fresh)).toBe(0.0024);
    expect(trackingSelectionEstimateUsd(["chat_gpt", "perplexity"], fresh)).toBeNull();
    expect(defaultPromptRunEstimateUsd(2, fresh)).toBe(0.0024);
    expect(defaultPromptRunEstimateUsd(2, later)).toBe(0.0024);
    expect(defaultPromptRunEstimateUsd(0, fresh)).toBeNull();
  });

  it("builds a serializable card the client can total", () => {
    const card = trackingEnginePriceCard(fresh);
    expect(card).toEqual({ usdByEngine: { chat_gpt: 0.0012, gemini: 0.0012, google: 0.0012 } });
    expect(defaultPromptRunEstimateFromCard(card, 2)).toBe(defaultPromptRunEstimateUsd(2, fresh));
    expect(trackingSelectionEstimateFromCard(card, ["chat_gpt", "gemini"])).toBe(
      trackingSelectionEstimateUsd(["chat_gpt", "gemini"], fresh),
    );
    expect(trackingEnginePriceCard(later)).toEqual(card);
  });
});
