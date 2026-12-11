import { renderWithInstanceAdminMessages } from "@/i18n/test-support/render-with-feature-messages";
import { DEFAULT_OVERVIEW_REFRESH_POLICY } from "@/lib/project-overview-refresh/schema";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewRefreshPolicyCard } from "./OverviewRefreshPolicyCard";

const saveOverviewRefreshPolicyMock = vi.fn();

vi.mock("@/lib/actions/instance-features", () => ({
  saveOverviewRefreshPolicy: (...args: unknown[]) => saveOverviewRefreshPolicyMock(...args),
  setDomainVerificationEnabled: vi.fn(),
  setProjectSeoChallengeEnabled: vi.fn(),
}));

describe("OverviewRefreshPolicyCard", () => {
  beforeEach(() => {
    saveOverviewRefreshPolicyMock.mockReset();
    saveOverviewRefreshPolicyMock.mockImplementation(async (policy) => ({
      ok: true as const,
      policy,
    }));
  });

  it("saves self-hosted schedule settings without displaying Cloud plan or cost fields", async () => {
    renderWithInstanceAdminMessages(
      <OverviewRefreshPolicyCard
        editable
        initialPolicy={DEFAULT_OVERVIEW_REFRESH_POLICY}
        showCloudPolicy={false}
      />,
    );
    expect(screen.queryByTestId("policy-cost-free")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cloud Paid verified cadence" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Daily verified domain snapshots per owner"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Allow per-project opt-in schedules" }),
    ).toBeVisible();
    fireEvent.change(screen.getByLabelText("Default scheduled Site Audit pages"), {
      target: { value: "35" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save schedule policy" }));
    await waitFor(() => {
      expect(saveOverviewRefreshPolicyMock).toHaveBeenCalledWith({
        ...DEFAULT_OVERVIEW_REFRESH_POLICY,
        defaultSiteAuditMaxPages: 35,
      });
    });
  });

  it("renders live DataForSEO cost estimates and saves Daily cadence for Cloud Paid", async () => {
    renderWithInstanceAdminMessages(
      <OverviewRefreshPolicyCard
        editable
        initialPolicy={DEFAULT_OVERVIEW_REFRESH_POLICY}
        showCloudPolicy
      />,
    );

    expect(screen.getByTestId("policy-cost-free")).toHaveTextContent("$0.01/mo");
    expect(screen.getByTestId("policy-cost-paid")).toHaveTextContent("$0.05/mo");
    expect(screen.getByTestId("policy-cost-cap")).toHaveTextContent("$0.06/day");

    fireEvent.click(screen.getByRole("button", { name: "Cloud Paid verified cadence" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Daily" }));

    expect(screen.getByTestId("policy-cost-paid")).toHaveTextContent("$0.36/mo");

    const capInput = screen.getByLabelText("Daily verified domain snapshots per owner");
    fireEvent.change(capInput, { target: { value: "8" } });
    expect(screen.getByTestId("policy-cost-cap")).toHaveTextContent("$0.10/day");

    fireEvent.click(screen.getByRole("button", { name: "Save schedule policy" }));

    await waitFor(() => {
      expect(saveOverviewRefreshPolicyMock).toHaveBeenCalledWith({
        ...DEFAULT_OVERVIEW_REFRESH_POLICY,
        cloudPaidVerifiedCadence: "daily",
        cloudOwnerDailyCap: 8,
      });
    });
  });
});
