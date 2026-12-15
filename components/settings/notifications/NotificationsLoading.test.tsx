import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import {
  NotificationsLoading,
  NotificationsRouteLoading,
} from "@/components/settings/notifications/NotificationsLoading";
import sharedEn from "@/messages/core/en/shared.json";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("NotificationsLoading", () => {
  it("keeps the settled card order while notification data loads", () => {
    const { container } = render(<NotificationsLoading />);

    expect(
      [...container.querySelectorAll("[data-notification-loading-frame]")].map((frame) =>
        frame.getAttribute("data-notification-loading-frame"),
      ),
    ).toEqual(["channels", "delivery"]);
  });

  it("uses the notifications route boundary", () => {
    const { container } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <NotificationsRouteLoading />
      </FeatureMessagesProvider>,
    );

    expect(
      container.querySelector('[data-settings-loading-boundary="notifications"]'),
    ).toBeInTheDocument();
  });
});
