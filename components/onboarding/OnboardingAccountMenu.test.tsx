// @vitest-environment jsdom

import enOnboarding from "@/messages/core/en/onboarding.json";
import enShell from "@/messages/core/en/shell.json";
import { stubLocation } from "@/tests/location-test-support";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type Messages, NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OnboardingAccountMenu } from "./OnboardingAccountMenu";

const auth = vi.hoisted(() => ({ signOut: vi.fn(), notify: vi.fn(), assign: vi.fn() }));
vi.mock("@/lib/auth/client", () => ({ authClient: { signOut: auth.signOut } }));
vi.mock("@/lib/auth/session-end", () => ({ notifyAuthenticatedSessionEnd: auth.notify }));
let restoreLocation = () => {};
beforeEach(() => {
  vi.clearAllMocks();
  restoreLocation = stubLocation({ assign: auth.assign });
});
afterEach(() => restoreLocation());
function show(settings = false) {
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...enShell, ...enOnboarding } as unknown as Messages}
    >
      <OnboardingAccountMenu
        email="reader@example.com"
        initials="R"
        avatarSrc={null}
        settings={settings ? { href: "/subscribe/account", label: "Account settings" } : undefined}
      />
    </NextIntlClientProvider>,
  );
  return screen.getByRole("button", { name: "Account menu" });
}
it("keeps sign out behind the account trigger and reveals the full email even on compact layouts", async () => {
  const trigger = show(true);
  expect(trigger).toHaveAttribute("aria-haspopup", "menu");
  expect(screen.queryByText(enOnboarding.onboarding.logout)).toBeNull();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const menu = await screen.findByRole("menu");
  expect(menu).toHaveTextContent("reader@example.com");
  expect(screen.getByRole("menuitem", { name: "Account settings" })).toHaveAttribute(
    "href",
    "/subscribe/account",
  );
  expect(screen.getByRole("menuitem", { name: enOnboarding.onboarding.logout })).toBeVisible();
  fireEvent.keyDown(menu, { key: "Escape" });
  await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
  expect(auth.signOut).not.toHaveBeenCalled();
});
it("only ends the session after sign out succeeds, and lets the owner retry", async () => {
  auth.signOut
    .mockResolvedValueOnce({ error: { status: 500 } })
    .mockResolvedValueOnce({ error: null });
  fireEvent.click(show());
  const logout = await screen.findByRole("menuitem", { name: enOnboarding.onboarding.logout });
  expect(screen.queryByRole("menuitem", { name: "Account settings" })).toBeNull();
  fireEvent.click(logout);
  expect(await screen.findByRole("alert")).toHaveTextContent(enShell.shell.userMenu.signOutError);
  expect(auth.assign).not.toHaveBeenCalled();
  expect(auth.notify).not.toHaveBeenCalled();
  fireEvent.click(logout);
  await waitFor(() => expect(auth.assign).toHaveBeenCalledWith("/login"));
  expect(auth.notify).toHaveBeenCalledOnce();
});
