import SettingsBillingLoading from "@/app/(regional)/app/(workspace)/[project]/settings/(sections)/billing/loading";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { renderAccountBillingLoading } from "@/components/settings/billing/account-extension";
import { BillingLoading, UsageCardsLoading } from "@/components/settings/usage/UsageLoading";
import sharedEn from "@/messages/core/en/shared.json";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/settings/billing/account-extension", () => ({
  renderAccountBillingLoading: vi.fn(() => null),
}));

afterEach(() => {
  vi.mocked(renderAccountBillingLoading).mockReturnValue(null);
});

describe("UsageCardsLoading", () => {
  it("keeps one loader frame for each settled card", () => {
    const { container } = render(<UsageCardsLoading />);

    expect(container.querySelectorAll("[data-settings-loading-frame]")).toHaveLength(2);
    expect(container.querySelector('[data-settings-loading-frame="plan"]')).toBeInTheDocument();
    expect(
      container.querySelector('[data-settings-loading-frame="provider-usage"]'),
    ).toBeInTheDocument();
    const providerFrame = container.querySelector('[data-settings-loading-frame="provider-usage"]');
    expect(providerFrame).toBeInTheDocument();
    expect(providerFrame).toHaveClass("min-h-0");
    expect(providerFrame?.className).not.toMatch(/(?:^|\s)(?:min-h|h)-\[/);
    expect(
      container.querySelector('[data-usage-loading-footer="provider-usage"]'),
    ).toBeInTheDocument();
  });

  it("switches Billing loading route via the billing extension bridge", () => {
    vi.mocked(renderAccountBillingLoading).mockReturnValue(null);
    const oss = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <SettingsBillingLoading />
      </FeatureMessagesProvider>,
    );
    expect(oss.container.querySelector('[data-settings-loading-frame="plan"]')).not.toBeNull();
    oss.unmount();

    vi.mocked(renderAccountBillingLoading).mockReturnValue(
      <div data-custom-account-billing-loading="" />,
    );
    const custom = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <SettingsBillingLoading />
      </FeatureMessagesProvider>,
    );
    expect(custom.container.querySelector("[data-custom-account-billing-loading]")).not.toBeNull();
    custom.unmount();

    const directOss = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <BillingLoading />
      </FeatureMessagesProvider>,
    );
    expect(
      directOss.container.querySelector('[data-settings-loading-frame="plan"]'),
    ).not.toBeNull();
  });
});
