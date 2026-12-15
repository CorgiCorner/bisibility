import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { DevelopersLoading } from "@/components/settings/developers/DevelopersLoading";
import sharedEn from "@/messages/core/en/shared.json";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("DevelopersLoading", () => {
  it("keeps one loading frame for each settled Developers card", () => {
    const { container } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <DevelopersLoading />
      </FeatureMessagesProvider>,
    );

    expect(container.querySelectorAll("[data-settings-loading-frame]")).toHaveLength(2);
    expect(container.querySelector('[data-settings-loading-frame="api-keys"]')).not.toBeNull();
    expect(
      container.querySelector('[data-settings-loading-frame="deploy-webhooks"]'),
    ).not.toBeNull();
  });
});
