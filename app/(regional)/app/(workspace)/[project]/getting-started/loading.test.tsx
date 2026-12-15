import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { SETUP_STEP_DEFINITIONS } from "@/lib/getting-started/setup-steps";
import sharedEn from "@/messages/core/en/shared.json";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import GettingStartedLoading from "./loading";

describe("GettingStartedLoading", () => {
  it("matches the final page anatomy with an accessible outside status announcement", () => {
    const { container, getByRole } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <GettingStartedLoading />
      </FeatureMessagesProvider>,
    );

    const status = getByRole("status");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(status.closest("[aria-hidden='true']")).toBeNull();

    const content = container.firstElementChild;
    expect(content).toHaveClass("mx-auto", "max-w-[1040px]");
    expect(content).not.toHaveClass("max-w-[1400px]");
    expect(
      container.querySelectorAll('[class~="motion-safe:animate-pulse"]').length,
    ).toBeGreaterThan(12);
    expect(container.querySelectorAll("section")).toHaveLength(2);
    expect(
      container.querySelectorAll(
        '[data-testid="getting-started-loading-grid"] > section:first-child > div',
      ),
    ).toHaveLength(SETUP_STEP_DEFINITIONS.length);
    expect(container.querySelector('[data-testid="getting-started-loading-grid"]')).toHaveClass(
      "lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]",
    );
    expect(container.querySelector("[aria-hidden='true']")?.textContent).toBe("");
  });
});
