import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AttemptHistoryTable } from "./AttemptHistoryTable";
import { attempt, historyPages } from "./history.test-fixture";

describe("attempt history deferral labels", () => {
  it("translates a stored code and a legacy sentence to the short label", () => {
    const page = historyPages(0).attempts;
    render(
      <AttemptHistoryTable
        page={{
          ...page,
          records: [
            attempt(0, { deferredReason: "quote_unavailable", status: "deferred" }),
            attempt(1, {
              deferredReason: "Provider request has no confirmed monetary estimate",
              status: "deferred",
            }),
          ],
          totalCount: 2,
        }}
        timeZone="UTC"
      />,
    );

    const labels = screen.getAllByText("Price unavailable");
    expect(labels).toHaveLength(2);
    for (const label of labels) expect(label).toHaveClass("text-fg-muted");
    expect(screen.queryByText("quote_unavailable")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Provider request has no confirmed monetary estimate"),
    ).not.toBeInTheDocument();
  });
});

it("localizes incomplete organic coverage in check details", () => {
  const page = historyPages(0).attempts;
  render(
    <AttemptHistoryTable
      page={{
        ...page,
        records: [attempt(0, { status: "failed", errorCode: "organic_depth_not_covered" })],
        totalCount: 1,
      }}
      timeZone="UTC"
    />,
  );
  expect(screen.getByText(/did not cover the requested depth/)).toBeVisible();
  expect(screen.getByText(/no position or absence could be established/)).toBeVisible();
  expect(screen.queryByText("organic_depth_not_covered")).not.toBeInTheDocument();
  expect(screen.queryByText(/temporarily unavailable|try again|retry|not charged/i)).toBeNull();
});

it("loads saved diagnostics on open and links to the check's exact run", async () => {
  const page = historyPages(0).attempts;
  const record = attempt(0, { status: "failed", errorCode: "provider_transient" });
  const runId = "rcr_aaaaaaaaaaaaaaaaaaaaaaaa";
  const readDiagnostics = vi.fn(async () => ({
    ok: true as const,
    value: {
      message: "DataForSEO task submission failed with HTTP 503, status 50301.",
      httpStatus: "503",
      providerStatus: "50301",
      runId,
      resultUnconfirmed: false,
    },
  }));
  render(
    <AttemptHistoryTable
      page={{ ...page, records: [record], totalCount: 1 }}
      readDiagnostics={readDiagnostics}
      timeZone="UTC"
    />,
  );
  expect(readDiagnostics).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
  });
  expect(readDiagnostics).toHaveBeenCalledExactlyOnceWith(record.id);
  const runLink = await screen.findByRole("link", { name: "View run" });
  expect(runLink).toHaveAttribute("href", `/app/${page.projectId}/runs/rank-checks/${runId}`);
  expect(screen.getByText("503")).toBeVisible();
  expect(screen.getByText("50301")).toBeVisible();
  expect(screen.getByText(/task submission failed/)).toBeVisible();
});

it("explains Bisibility and DataForSEO codes and identifies a code matched from a saved message", async () => {
  const page = historyPages(0).attempts;
  const record = attempt(0, {
    status: "failed",
    provider: "dataforseo",
    errorCode: "provider_transient",
  });
  render(
    <AttemptHistoryTable
      page={{ ...page, records: [record], totalCount: 1 }}
      readDiagnostics={async () => ({
        ok: true,
        value: {
          message: "Internal SE Server Error.",
          httpStatus: null,
          providerStatus: null,
          runId: null,
          resultUnconfirmed: true,
        },
      })}
      timeZone="UTC"
    />,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
  });
  expect(await screen.findByText("40101")).toBeVisible();
  expect(screen.getByText("Matched from the saved message")).toBeVisible();
  expect(screen.getByText("Internal SE Server Error.")).toBeVisible();
  expect(
    screen.getByRole("button", { name: /search engine returned an error, so no ranking/ }),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: /Bisibility classified the failure as temporary/ }),
  ).toBeVisible();
});
