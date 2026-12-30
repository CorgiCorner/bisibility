import { renderWithGeneralSettingsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import {
  checkProjectDomainVerification,
  detectProjectDnsProvider,
  detectProjectDomainConnect,
  startProjectDomainConnect,
  startProjectDomainVerification,
} from "@/lib/actions/domain-verification";
import { CLOUDFLARE_DNS_RECORDS_URL } from "@/lib/domain-verification/dns-provider";
import { routerMock } from "@/tests/next-navigation";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DomainVerificationCard } from "./DomainVerificationCard";
import { DOMAIN_CONNECT_CHECK_DELAYS_MS } from "./domain-connect-return";

vi.mock("@/lib/actions/domain-verification", () => ({
  startProjectDomainVerification: vi.fn(),
  checkProjectDomainVerification: vi.fn(),
  detectProjectDnsProvider: vi.fn(),
  detectProjectDomainConnect: vi.fn(),
  startProjectDomainConnect: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(detectProjectDnsProvider).mockResolvedValue(null);
  vi.mocked(detectProjectDomainConnect).mockResolvedValue(null);
});
const pending = {
  domain: "example.com",
  method: "dns_txt",
  dns_host: "_bisibility.example.com",
  dns_value: "bisibility-site-verification=CHALLENGE",
  verified_at: null,
  last_checked_at: null,
  last_check_result: null,
  failures: 0,
  revoked_at: null,
};
it("starts a DNS challenge and checks it", async () => {
  vi.mocked(startProjectDomainVerification).mockResolvedValue(pending);
  vi.mocked(checkProjectDomainVerification).mockResolvedValue({
    ...pending,
    verified_at: "2026-11-06T00:00:00.000Z",
  });
  const user = userEvent.setup();
  render(<DomainVerificationCard projectId="prj_example" canEdit initial={null} />);
  await user.click(screen.getByRole("button", { name: "Use DNS TXT" }));
  expect(await screen.findByText("_bisibility.example.com")).toBeVisible();
  expect(screen.getByText("bisibility-site-verification=CHALLENGE")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Check now" }));
  expect(await screen.findByText("Verified by DNS")).toBeVisible();
  expect(checkProjectDomainVerification).toHaveBeenCalledWith({ projectId: "prj_example" });
}, 30_000);
it("does not allow changes when the project is read-only", () => {
  render(<DomainVerificationCard projectId="prj_example" canEdit={false} initial={pending} />);
  expect(screen.getByRole("button", { name: "Use DNS TXT" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Check now" })).toBeDisabled();
});
it("copies the TXT value", async () => {
  const user = userEvent.setup();
  const copy = vi.spyOn(navigator.clipboard, "writeText");
  render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
  await user.click(screen.getByRole("button", { name: "Copy value" }));
  expect(copy).toHaveBeenCalledWith("bisibility-site-verification=CHALLENGE");
  expect(await screen.findByText("Copied.")).toBeVisible();
});
it("shows Cloudflare DNS quick-setup controls when Cloudflare NS are detected", async () => {
  vi.mocked(detectProjectDnsProvider).mockResolvedValue("cloudflare");
  const user = userEvent.setup();
  const copy = vi.spyOn(navigator.clipboard, "writeText");
  render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
  expect(await screen.findByText("Cloudflare DNS detected")).toBeVisible();
  const link = screen.getByRole("link", { name: "Open Cloudflare DNS" });
  expect(link).toHaveAttribute("href", CLOUDFLARE_DNS_RECORDS_URL);
  await user.click(screen.getByRole("button", { name: "Copy _bisibility" }));
  expect(copy).toHaveBeenCalledWith("_bisibility");
});
it("hides Cloudflare DNS quick-setup when the domain is already verified", () => {
  vi.mocked(detectProjectDnsProvider).mockResolvedValue("cloudflare");
  render(
    <DomainVerificationCard
      projectId="prj_example"
      canEdit
      initial={{ ...pending, verified_at: "2026-11-06T00:00:00.000Z" }}
    />,
  );
  expect(screen.queryByText("Cloudflare DNS detected")).not.toBeInTheDocument();
});
it("renders Connect with Cloudflare when Domain Connect is ready and triggers apply navigation", async () => {
  vi.mocked(detectProjectDnsProvider).mockResolvedValue("cloudflare");
  vi.mocked(detectProjectDomainConnect).mockResolvedValue({
    providerDisplayName: "Cloudflare",
    providerId: "cloudflare.com",
    ready: true,
    templateStatus: "supported",
  });
  vi.mocked(startProjectDomainConnect).mockResolvedValue({
    ok: true,
    applyUrl: "https://dash.cloudflare.com/domainconnect/apply?sig=test",
    providerDisplayName: "Cloudflare",
    verification: pending,
  });

  const navigateSpy = vi.fn();
  const user = userEvent.setup();
  render(
    <DomainVerificationCard
      projectId="prj_example"
      canEdit
      initial={pending}
      onNavigate={navigateSpy}
    />,
  );
  const connectButton = await screen.findByRole("button", { name: "Connect with Cloudflare" });
  expect(connectButton).toBeVisible();
  await user.click(connectButton);
  expect(startProjectDomainConnect).toHaveBeenCalledWith({
    projectId: "prj_example",
    returnPath: expect.any(String),
  });
  expect(navigateSpy).toHaveBeenCalledWith(
    "https://dash.cloudflare.com/domainconnect/apply?sig=test",
  );
});
it("falls back to manual Cloudflare setup when Domain Connect template is not onboarded", async () => {
  vi.mocked(detectProjectDnsProvider).mockResolvedValue("cloudflare");
  vi.mocked(detectProjectDomainConnect).mockResolvedValue({
    providerDisplayName: "Cloudflare",
    providerId: "cloudflare.com",
    ready: false,
    templateStatus: "not_onboarded",
  });

  render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
  expect(await screen.findByText("Cloudflare DNS detected")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Connect with Cloudflare" })).not.toBeInTheDocument();
});
it("auto-checks domain verification when returning from Domain Connect", async () => {
  vi.mocked(checkProjectDomainVerification).mockResolvedValue({
    ...pending,
    verified_at: "2026-12-08T12:00:00.000Z",
  });
  window.history.replaceState({}, "", "/app/settings?domainConnect=returned");
  const replaceState = vi.spyOn(window.history, "replaceState");

  try {
    render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
    await waitFor(() => {
      expect(checkProjectDomainVerification).toHaveBeenCalledWith({ projectId: "prj_example" });
    });
    expect(replaceState).toHaveBeenCalled();
    expect(await screen.findByText("Verified by DNS")).toBeVisible();
  } finally {
    replaceState.mockRestore();
    window.history.replaceState({}, "", "/");
  }
});
it("hides the premature Cloudflare hint before DNS TXT is started when Domain Connect is not ready", async () => {
  vi.mocked(detectProjectDnsProvider).mockResolvedValue("cloudflare");
  vi.mocked(detectProjectDomainConnect).mockResolvedValue({
    providerDisplayName: "Cloudflare",
    providerId: "cloudflare.com",
    ready: false,
    templateStatus: "not_onboarded",
  });

  render(
    <DomainVerificationCard
      canEdit
      embedded
      headerDescription="Add a one-time TXT record at your DNS provider."
      headerTitle="Or verify with a DNS TXT record"
      initial={null}
      projectId="prj_example"
    />,
  );
  expect(screen.getByText("Or verify with a DNS TXT record")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Not verified");
  await waitFor(() => {
    expect(detectProjectDnsProvider).toHaveBeenCalledWith({ projectId: "prj_example" });
  });
  expect(
    screen.queryByText("Cloudflare DNS detected. Choose DNS TXT for guided Cloudflare setup."),
  ).not.toBeInTheDocument();
});
it("redirects to returnTo when domain verification completes", async () => {
  vi.mocked(checkProjectDomainVerification).mockResolvedValue({
    ...pending,
    verified_at: "2026-12-09T12:00:00.000Z",
  });
  const user = userEvent.setup();
  render(
    <DomainVerificationCard
      projectId="prj_example"
      canEdit
      initial={pending}
      returnTo="/app/projects"
    />,
  );
  await user.click(screen.getByRole("button", { name: "Check now" }));
  await waitFor(() => {
    expect(routerMock.push).toHaveBeenCalledWith("/app/projects");
  });
  expect(routerMock.refresh).toHaveBeenCalled();
});
it("starts Search Console OAuth when Use Search Console is clicked without existing proof", async () => {
  const pendingSearch = { ...pending, method: "search_console" };
  vi.mocked(startProjectDomainVerification).mockResolvedValue(pendingSearch);
  vi.mocked(checkProjectDomainVerification).mockResolvedValue(pendingSearch);
  const navigateSpy = vi.fn();
  const user = userEvent.setup();

  render(
    <DomainVerificationCard
      projectId="prj_example"
      canEdit
      initial={null}
      gscInstallHref="/api/integrations/google/install?projectId=prj_example&provider=gsc"
      onNavigate={navigateSpy}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Use Search Console" }));
  expect(startProjectDomainVerification).toHaveBeenCalledWith({
    projectId: "prj_example",
    method: "search_console",
  });
  expect(checkProjectDomainVerification).toHaveBeenCalledWith({ projectId: "prj_example" });
  expect(navigateSpy).toHaveBeenCalledWith(
    "/api/integrations/google/install?projectId=prj_example&provider=gsc",
  );
});
it("verifies immediately when Search Console already has valid proof", async () => {
  const pendingSearch = { ...pending, method: "search_console" };
  vi.mocked(startProjectDomainVerification).mockResolvedValue(pendingSearch);
  vi.mocked(checkProjectDomainVerification).mockResolvedValue({
    ...pendingSearch,
    verified_at: "2026-12-09T12:00:00.000Z",
  });
  const navigateSpy = vi.fn();
  const user = userEvent.setup();

  render(
    <DomainVerificationCard
      projectId="prj_example"
      canEdit
      initial={null}
      gscInstallHref="/api/integrations/google/install?projectId=prj_example&provider=gsc"
      onNavigate={navigateSpy}
      returnTo="/app/projects"
    />,
  );
  await user.click(screen.getByRole("button", { name: "Use Search Console" }));
  await waitFor(() => {
    expect(routerMock.push).toHaveBeenCalledWith("/app/projects");
  });
  expect(navigateSpy).not.toHaveBeenCalled();
});
it("shows clear feedback when Check now finds no verification proof yet", async () => {
  vi.mocked(checkProjectDomainVerification).mockResolvedValue(pending);
  const user = userEvent.setup();

  render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
  await user.click(screen.getByRole("button", { name: "Check now" }));
  expect(
    await screen.findByText(
      "Verification proof not found yet. Add the record or connect Search Console, then try again.",
    ),
  ).toBeVisible();
});

it("preserves Check now feedback when initial props refresh after revalidation", async () => {
  const refreshed = {
    ...pending,
    last_checked_at: "2026-12-13T16:00:00.000Z",
    last_check_result: "missing",
    failures: 1,
  };
  vi.mocked(checkProjectDomainVerification).mockResolvedValue(refreshed);
  const user = userEvent.setup();

  const view = render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
  await user.click(screen.getByRole("button", { name: "Check now" }));
  const feedback =
    "Verification proof not found yet. Add the record or connect Search Console, then try again.";
  expect(await screen.findByText(feedback)).toBeVisible();

  view.rerender(<DomainVerificationCard projectId="prj_example" canEdit initial={refreshed} />);
  expect(screen.getByText(feedback)).toBeVisible();
});

it("shows error feedback when Check now reports timeout or unavailable", async () => {
  vi.mocked(checkProjectDomainVerification).mockResolvedValue({
    ...pending,
    last_check_result: "timeout",
    failures: 1,
  });
  const user = userEvent.setup();

  render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
  await user.click(screen.getByRole("button", { name: "Check now" }));
  expect(await screen.findByText("Could not update domain verification. Try again.")).toBeVisible();
});

describe("return from the DNS provider", () => {
  const verified = { ...pending, verified_at: "2026-12-30T12:00:00.000Z" };
  const totalDelay = DOMAIN_CONNECT_CHECK_DELAYS_MS.reduce((sum, delay) => sum + delay, 0);
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState({}, "", "/app/settings?tab=dns&domainConnect=returned");
  });
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState({}, "", "/");
  });

  it("keeps checking until the new record is visible, then finishes", async () => {
    vi.mocked(checkProjectDomainVerification)
      .mockResolvedValueOnce({ ...pending, last_check_result: "missing" })
      .mockResolvedValueOnce({ ...pending, last_check_result: "timeout" })
      .mockResolvedValue(verified);
    const onVerified = vi.fn();
    render(
      <StrictMode>
        <DomainVerificationCard
          projectId="prj_example"
          canEdit
          initial={pending}
          onVerified={onVerified}
        />
      </StrictMode>,
    );
    await advance(0);
    expect(checkProjectDomainVerification).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Checking the new DNS record/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Check now" })).toBeDisabled();
    expect(window.location.search).toBe("?tab=dns");

    await advance(totalDelay);
    expect(checkProjectDomainVerification).toHaveBeenCalledTimes(3);
    expect(screen.getByText("Verified by DNS")).toBeVisible();
    expect(screen.queryByText(/Checking the new DNS record/)).not.toBeInTheDocument();
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it("explains what happens next when the record is still not visible", async () => {
    vi.mocked(checkProjectDomainVerification).mockResolvedValue({
      ...pending,
      last_check_result: "missing",
    });
    render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
    await advance(totalDelay);
    expect(checkProjectDomainVerification).toHaveBeenCalledTimes(
      DOMAIN_CONNECT_CHECK_DELAYS_MS.length,
    );
    expect(screen.getByText(/The DNS record is not visible yet/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Check now" })).toBeEnabled();
  });

  it("does not check after a cancelled setup and keeps the manual record", async () => {
    window.history.replaceState(
      {},
      "",
      "/app/settings?tab=dns&domainConnect=returned&error=access_denied&error_description=user_cancel",
    );
    render(<DomainVerificationCard projectId="prj_example" canEdit initial={pending} />);
    await advance(totalDelay);
    expect(checkProjectDomainVerification).not.toHaveBeenCalled();
    expect(screen.getByText(/setup at your DNS provider was not finished/)).toBeVisible();
    expect(screen.getByText("bisibility-site-verification=CHALLENGE")).toBeVisible();
    expect(window.location.search).toBe("?tab=dns");
  });

  it("stops checking when the card closes", async () => {
    vi.mocked(checkProjectDomainVerification).mockResolvedValue(pending);
    const view = render(
      <DomainVerificationCard projectId="prj_example" canEdit initial={pending} />,
    );
    await advance(0);
    view.unmount();
    await advance(totalDelay);
    expect(checkProjectDomainVerification).toHaveBeenCalledTimes(1);
  });
});
