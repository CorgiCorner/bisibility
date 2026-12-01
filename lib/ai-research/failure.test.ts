import { AI_ACCESS_REFUSED } from "@/lib/providers/ai-access";
import { ProviderCallError } from "@/lib/providers/call-error";
import { describe, expect, it } from "vitest";
import { researchFailure } from "./failure";

describe("research failure classification", () => {
  it("keeps the generic provider failure for an ordinary rejected request", () => {
    const classified = researchFailure(
      new ProviderCallError("AI provider rejected the request.", 3),
      true,
    );
    expect(classified).toMatchObject({
      costCents: 3,
      costStatus: "confirmed",
      message: expect.stringContaining("provider_failure"),
    });
  });
  it("surfaces the actionable message for a missing AI access refusal", () => {
    const refusal = new ProviderCallError(
      "AI Visibility needs AI/LLM API access enabled on your DataForSEO account.",
      0,
      AI_ACCESS_REFUSED,
    );
    expect(researchFailure(refusal, true)).toMatchObject({
      costCents: 0,
      costStatus: "confirmed",
      message: "AI Visibility needs AI/LLM API access enabled on your DataForSEO account.",
    });
  });
});
