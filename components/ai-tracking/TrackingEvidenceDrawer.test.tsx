import { DeploymentModeProvider } from "@/components/shell/DeploymentModeProvider";
import { renderWithFeatureMessages } from "@/i18n/test-support/render-with-feature-messages";
import type { Evidence } from "@/lib/ai-tracking/contract";
import type { TrackingSampleRow } from "@/lib/ai-tracking/projections/workspace";
import tracking from "@/messages/core/en/project-ai-tracking.json";
import shared from "@/messages/core/en/shared.json";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { TrackingEvidenceDrawer } from "./TrackingEvidenceDrawer";

const messages = { ...shared, ...tracking };

afterEach(() => {
  cleanup();
});

function evidence(providerStatus: string | null): Evidence {
  return {
    answerText: null,
    answerTruncated: false,
    raw: null,
    rawTruncated: false,
    searchResults: [],
    requestedLocale: null,
    effectiveLocale: null,
    localeMechanism: null,
    requestedModel: null,
    actualModel: null,
    providerStatus,
    observedAt: "2026-11-20T09:00:00.000Z",
    fetchedAt: "2026-11-20T09:00:01.000Z",
    recordedSource: "fresh",
  };
}

function sample(providerStatus: string | null): TrackingSampleRow {
  return {
    id: "asm_access",
    measurement: "unavailable",
    source: "model_api",
    engine: "chat_gpt",
    prompt: "Which products help?",
    promptRevisionId: "apr_neutral",
    evidence: evidence(providerStatus),
    citations: [],
    costUsd: "0",
    costState: "confirmed",
  };
}

function view(row: TrackingSampleRow, deploymentMode: "cloud" | "self-host") {
  return renderWithFeatureMessages(
    <DeploymentModeProvider deploymentMode={deploymentMode}>
      <TrackingEvidenceDrawer sample={row} onClose={() => undefined} />
    </DeploymentModeProvider>,
    { messages, timeZone: "UTC" },
  );
}

it.each(["provider_account_restricted", "40104"] as const)(
  "shows the self-host AI access action for providerStatus %s",
  (providerStatus) => {
    view(sample(providerStatus), "self-host");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("AI Visibility needs AI/LLM API access");
    expect(alert.textContent).toContain("Enable the AI Optimization API");
  },
);

it("tells cloud users to contact support instead of blaming their account", () => {
  view(sample("provider_account_restricted"), "cloud");
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Contact support");
  expect(alert.textContent).toContain("not the cause");
});

it("keeps the ordinary unavailable sample without an access action", () => {
  view(sample("40001"), "self-host");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByText("No complete answer is available for this sample.")).toBeInTheDocument();
});
