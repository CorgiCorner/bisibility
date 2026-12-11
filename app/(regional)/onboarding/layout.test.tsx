import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  demo: { value: null as object | null },
  deployment: { isCloud: true },
  firstRunGate: vi.fn(),
  loadCoreMessages: vi.fn(),
  runtime: vi.fn(),
  requireSession: vi.fn(),
  accountDataSource: vi.fn(async (children: ReactNode) => children),
  supportWidget: vi.fn(() => <aside data-testid="support-extension" />),
}));

vi.mock("@/components/shell/AccountNoticeExtension", () => ({
  renderCapacityNoticeExtension: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/components/settings/AccountDataSourceExtension", () => ({
  renderAccountDataSourceExtension: mocks.accountDataSource,
}));
vi.mock("@/components/onboarding/OnboardingLogoutButton", () => ({
  OnboardingLogoutButton: () => <span data-testid="logout-button">Log out</span>,
}));
vi.mock("@/components/ui/Avatar", () => ({
  Avatar: ({ initials, src }: { initials: string; src?: string | null }) => (
    <span data-src={src ?? ""} data-testid="onboarding-avatar">
      {initials}
    </span>
  ),
}));
vi.mock("@/components/ui/BrandLockup", () => ({
  BrandLockup: () => <span data-testid="brand-lockup">bisibility</span>,
}));
vi.mock("@/components/ui/ThemeSegments", () => ({
  ThemeSegments: ({ size }: { size?: "sm" | "md" }) => (
    <span data-size={size} data-testid="theme-segments" />
  ),
}));
vi.mock("@/components/shell/types", () => ({
  shellUserEmail: (user: { email: string }) => user.email,
}));
vi.mock("@/lib/avatar/initials", () => ({
  initials: () => "A",
}));
vi.mock("@/lib/avatar/gravatar", () => ({
  gravatarUrl: (email: string, size: number) =>
    `https://www.gravatar.com/avatar/test?d=404&s=${size * 2}&e=${email}`,
}));
vi.mock("@/lib/auth/first-run", () => ({
  redirectToSetupIfFirstRun: mocks.firstRunGate,
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/i18n/document-locale.server", () => ({
  resolveRegionalDocumentLocale: mocks.runtime,
}));
vi.mock("@/i18n/catalog-loader.server", () => ({ loadCoreMessages: mocks.loadCoreMessages }));
vi.mock("@/components/i18n/FeatureMessagesProvider", () => ({
  FeatureMessagesProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/dates/DateFormatProvider", () => ({
  DateFormatProvider: ({ children }: { children: ReactNode }) => children,
  DateDisplayProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/dates/request", () => ({
  getResolvedDateFormat: vi.fn().mockResolvedValue({ preference: "auto", resolved: "en-US" }),
}));
vi.mock("@/lib/app-extensions", () => ({
  appExtensions: {
    guardAccountSurface: vi.fn().mockResolvedValue(undefined),
    renderAccountDeletionSlot: async (children: unknown) => children,
    renderSupportWidget: mocks.supportWidget,
  },
}));
vi.mock("@/lib/deployment/deployment", () => ({
  get isCloud() {
    return mocks.deployment.isCloud;
  },
}));
vi.mock("@/lib/demo/config", () => ({ readDemoConfig: () => mocks.demo.value }));
vi.mock("@/lib/seo/noindex", () => ({
  createNoindexMetadata: (metadata: { description?: string; title?: string }) => ({
    ...metadata,
    robots: { follow: false, index: false },
  }),
}));

import OnboardingLayout, { generateMetadata } from "./layout";

describe("onboarding setup-first gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.demo.value = { kind: "disabled" };
    mocks.deployment.isCloud = true;
    mocks.firstRunGate.mockResolvedValue(undefined);
    mocks.requireSession.mockResolvedValue({
      session: { expiresAt: new Date("2026-09-10T12:00:00.000Z") },
      user: { email: "admin@example.com", id: "user_1" },
    });
    mocks.runtime.mockResolvedValue({ locale: "en", timeZone: "UTC" });
    mocks.loadCoreMessages.mockResolvedValue({
      onboarding: {
        layout: { copyright: "© 2026 bisibility", notYou: "Not you?" },
        metadata: { description: "Onboarding", title: "Onboarding" },
      },
    });
  });

  it("renders onboarding after setup is complete", async () => {
    const result = await OnboardingLayout({ children: <div>Onboarding content</div> });

    expect(renderToStaticMarkup(result)).toContain("Onboarding content");
    expect(mocks.firstRunGate).toHaveBeenCalledOnce();
    expect(mocks.runtime).toHaveBeenCalledOnce();
    expect(mocks.loadCoreMessages).toHaveBeenCalledWith("en", [
      "shared",
      "auth",
      "onboarding",
      "projectIntegrations",
      "projectCostEstimate",
      "projectSettingsTracking",
    ]);
    expect(mocks.supportWidget).toHaveBeenCalledOnce();
    expect(mocks.supportWidget).toHaveBeenCalledWith({
      expiresAt: new Date("2026-09-10T12:00:00.000Z"),
      userId: "user_1",
    });
  });

  it("leaves the account offer scope to the project-aware page", async () => {
    const result = await OnboardingLayout({ children: <div>Onboarding content</div> });
    expect(renderToStaticMarkup(result)).toContain("Onboarding content");
    expect(mocks.accountDataSource).not.toHaveBeenCalled();
  });

  it("places the theme switch in a content-column footer after the signed-in header", async () => {
    const result = await OnboardingLayout({ children: <div>Onboarding content</div> });
    const markup = renderToStaticMarkup(result);

    expect(markup).toContain("flex min-h-dvh flex-col items-center bg-bg px-4 py-[46px] text-fg");
    expect(markup).not.toContain("pb-[120px]");
    expect(markup).toContain("w-full max-w-[940px] flex-1 flex-col");
    expect(markup).toContain('aria-hidden="true" class="h-4 w-px bg-border"');
    expect(markup).not.toContain("·");
    expect(markup).toMatch(/admin@example\.com[\s\S]*Not you\?[\s\S]*data-testid="logout-button"/);
    expect(markup).toContain(
      'data-src="https://www.gravatar.com/avatar/test?d=404&amp;s=44&amp;e=admin@example.com"',
    );
    expect(markup).toContain('data-testid="onboarding-avatar"');
    expect(markup).toContain("mt-auto pt-14");
    expect(markup).toMatch(
      /<footer[^>]*border-border border-t[^>]*>[\s\S]*© 2026 bisibility[\s\S]*data-size="sm"[\s\S]*data-testid="theme-segments"[\s\S]*<\/footer>/,
    );
  });

  it("redirects to setup before rendering tenant onboarding", async () => {
    mocks.firstRunGate.mockRejectedValue(new Error("NEXT_REDIRECT:/setup"));

    await expect(OnboardingLayout({ children: <div>Hidden</div> })).rejects.toThrow(
      "NEXT_REDIRECT:/setup",
    );

    expect(mocks.requireSession).not.toHaveBeenCalled();
    expect(mocks.supportWidget).not.toHaveBeenCalled();
  });

  it("uses the request document locale for noindex metadata without loading a session", async () => {
    mocks.runtime.mockResolvedValue({ locale: "pl", timeZone: "UTC" });
    mocks.loadCoreMessages.mockResolvedValue({
      onboarding: {
        metadata: { description: "Skonfiguruj projekt bisibility.", title: "Konfiguracja" },
      },
    });

    await expect(generateMetadata()).resolves.toEqual({
      description: "Skonfiguruj projekt bisibility.",
      robots: { follow: false, index: false },
      title: "Konfiguracja",
    });
    expect(mocks.runtime).toHaveBeenCalledOnce();
    expect(mocks.loadCoreMessages).toHaveBeenCalledWith("pl", ["onboarding"]);
    expect(mocks.firstRunGate).not.toHaveBeenCalled();
    expect(mocks.requireSession).not.toHaveBeenCalled();
  });

  it.each([
    ["self-host", false, { kind: "disabled" }],
    ["legacy demo", true, { kind: "legacy-read-only" }],
    ["editable demo", true, { kind: "editable" }],
  ])("does not render support or recording for %s", async (_name, isCloud, demo) => {
    mocks.deployment.isCloud = isCloud;
    mocks.demo.value = demo;

    const result = await OnboardingLayout({ children: <div>Onboarding content</div> });

    const markup = renderToStaticMarkup(result);
    expect(markup).not.toContain('data-testid="support-extension"');
    expect(mocks.supportWidget).not.toHaveBeenCalled();
    if (demo.kind !== "disabled") expect(markup).not.toContain("data-replay-surface");
  });

  it("uses normal sign-in after setup when the session is absent or stale", async () => {
    mocks.requireSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(OnboardingLayout({ children: <div>Hidden</div> })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.firstRunGate).toHaveBeenCalledOnce();
  });
});
