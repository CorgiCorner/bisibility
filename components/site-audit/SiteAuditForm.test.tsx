import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import type { ActiveSiteAudit, SiteAuditAllowance } from "@/lib/site-audit/allowance";
import en from "@/messages/core/en/project-site-audit.json";
import sharedEn from "@/messages/core/en/shared.json";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteAuditForm } from "./SiteAuditForm";

vi.mock("@/components/settings/general/DomainVerificationCard", () => ({
  DomainVerificationCard: () => <div data-testid="domain-verification-card" />,
}));

const run = vi.fn(async () => undefined);

function renderForm(
  maxPages = 15,
  allowance?: SiteAuditAllowance,
  readActiveAudits?: () => Promise<ActiveSiteAudit[]>,
) {
  return render(
    <FeatureMessagesProvider locale="en" messages={{ ...sharedEn, ...en }} timeZone="UTC">
      <SiteAuditForm
        allowance={allowance}
        busy={false}
        canRun
        maxPages={maxPages}
        run={run}
        workerEnabled={false}
        readActiveAudits={readActiveAudits}
      />
    </FeatureMessagesProvider>,
  );
}

const allowance = {
  maxPages: 5000,
  perAudit: 5000,
  poolRemaining: 34100,
  poolResetsAt: "2026-12-01T00:00:00.000Z",
  trial: false,
  verification: "verified",
  verifiedMaxPages: 5000,
  activeAudits: 0,
  concurrentAudits: 3,
  alternatives: [{ name: "Agency", maxPages: 20000, perAudit: 20000, monthlyPool: 250000 }],
} satisfies SiteAuditAllowance;

describe("site audit form", () => {
  afterEach(() => window.history.replaceState({}, "", "/"));

  it("opens domain verification again after a return from the DNS provider", () => {
    const form = () => (
      <FeatureMessagesProvider locale="en" messages={{ ...sharedEn, ...en }} timeZone="UTC">
        <SiteAuditForm
          allowance={{ ...allowance, maxPages: 500, verification: "unverified", alternatives: [] }}
          busy={false}
          canRun
          maxPages={500}
          run={run}
          verification={{ projectId: "prj_example", initial: null, onVerified: vi.fn() }}
          workerEnabled={false}
        />
      </FeatureMessagesProvider>
    );
    const view = render(form());
    expect(screen.queryByTestId("domain-verification-card")).toBeNull();
    view.unmount();

    window.history.replaceState({}, "", "/app/audit?domainConnect=returned");
    render(form());
    expect(screen.getByTestId("domain-verification-card")).toBeVisible();
    // The card itself consumes the marker.
    expect(window.location.search).toBe("?domainConnect=returned");
  });

  it("shows the current account pool and compares plans for the typed size without losing the draft", () => {
    renderForm(allowance.maxPages, allowance);
    expect(screen.getByText(/34,100 pages left this month/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Compare plans" })).toBeNull();
    const field = screen.getByLabelText("Pages to check");
    fireEvent.change(field, { target: { value: "8000" } });
    fireEvent.blur(field);
    expect(field).toHaveValue(8000);
    expect(screen.getByText(/Agency includes 20,000 pages per audit and 250,000/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Compare plans" })).toHaveAttribute("target", "_blank");
    fireEvent.change(field, { target: { value: "22000" } });
    expect(screen.queryByRole("link", { name: "Compare plans" })).toBeNull();
  });

  it("shows the domain action when verification alone can increase the limit", () => {
    renderForm(500, { ...allowance, maxPages: 500, verification: "unverified", alternatives: [] });
    expect(screen.getByText("Ask a project admin to verify the domain.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Compare plans" })).toBeNull();
  });

  it("loads active audits on demand and links to the exact report", async () => {
    const read = vi.fn(
      async (): Promise<ActiveSiteAudit[]> => [
        {
          id: "agr_running",
          projectId: "prj_second",
          projectName: "Second project",
          reportId: "agr_running",
          kind: "audit",
          state: "running",
        },
      ],
    );
    renderForm(allowance.maxPages, { ...allowance, activeAudits: 3 }, read);
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "View active audits" }));
    expect(await screen.findByText("Second project")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open report" })).toHaveAttribute(
      "href",
      "/app/prj_second/site-audit?audit=agr_running",
    );
    expect(screen.getByRole("button", { name: "Run audit" })).toBeDisabled();
  });

  it("shows the renewal date and prevents starting at zero remaining capacity", () => {
    renderForm(0, { ...allowance, maxPages: 0, poolRemaining: 0, alternatives: [] });
    expect(screen.getByText("Pool renews on Dec 1, 2026 UTC.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run audit" })).toBeDisabled();
  });

  it("sets the field to the limit from the Max button", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Max" }));
    expect(screen.getByLabelText("Pages to check")).toHaveProperty("value", "15");
  });

  it("clamps the value to the allowed range on blur", () => {
    renderForm();
    const field = screen.getByLabelText("Pages to check");
    fireEvent.change(field, { target: { value: "99" } });
    fireEvent.blur(field);
    expect(field).toHaveProperty("value", "15");
    fireEvent.change(field, { target: { value: "0" } });
    fireEvent.blur(field);
    expect(field).toHaveProperty("value", "1");
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    expect(field).toHaveProperty("value", "1");
  });

  it("shows the limit error as soon as the typed value leaves the range", () => {
    renderForm();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByLabelText("Pages to check"), { target: { value: "20" } });
    const error = screen.getByRole("alert");
    expect(error.textContent).toBe("You can check up to 15 pages per audit right now.");
    expect(error.className).toContain("text-ui-caption");
    const field = screen.getByLabelText("Pages to check");
    expect(field.getAttribute("aria-describedby")).toBe("audit-pages-error");
    expect(field.getAttribute("step")).toBe("1");
    expect(run).not.toHaveBeenCalled();
  });

  it("places the cost helper under the controls", () => {
    renderForm();
    const helper = screen.getByText(/No provider credits/);
    const runButton = screen.getByRole("button", { name: "Run audit" });
    const controlsGroup = runButton.parentElement?.parentElement;
    const inputShell = screen.getByLabelText("Pages to check").closest("[data-input-shell]");
    expect(controlsGroup?.nextElementSibling).toContainElement(helper);
    expect(helper.className).toContain("text-ui-caption");
    expect(screen.queryByText(/Currently available/)).toBeNull();
    expect(inputShell?.className).toContain("min-h-10");
    expect(inputShell).toContainElement(screen.getByRole("button", { name: "Max" }));
    expect(runButton.className).toContain("min-h-10");
  });

  it("explains a zero page budget instead of offering a field", () => {
    renderForm(0);
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "No pages are available for an audit right now.",
    );
  });
});
