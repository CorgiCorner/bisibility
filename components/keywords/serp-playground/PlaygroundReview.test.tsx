import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { ComparisonPreview } from "@/lib/provider-comparison/types";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PlaygroundReview } from "./PlaygroundReview";

const keyword = {
  id: "",
  text: "Coffee",
  device: "desktop" as const,
  locationLabel: "United States",
};

function preview(fundingSource: "hosted" | "own"): ComparisonPreview {
  return {
    id: "preview",
    hash: "hash",
    expiresAt: "2099-01-01T00:00:00Z",
    depth: 20,
    keyword,
    sides: [
      {
        provider: "dataforseo",
        estimatedCostCents: 2,
        nativeUnit: "cents",
        nativeQuantity: 2,
        fundingSource,
      },
    ],
  };
}

function review(fundingSource: "hosted" | "own") {
  render(
    <PlaygroundReview
      busy={false}
      launch={() => undefined}
      onClose={() => undefined}
      openPrevious={() => undefined}
      review={{ preview: preview(fundingSource) }}
    />,
  );
}

describe("PlaygroundReview Credits estimate", () => {
  it("states that a hosted search price settles after the provider responds", () => {
    review("hosted");
    expect(screen.getByText(/final charge is settled/)).toBeInTheDocument();
  });

  it("keeps the settlement line off an own-key search", () => {
    review("own");
    expect(screen.queryByText(/final charge is settled/)).not.toBeInTheDocument();
  });
});
