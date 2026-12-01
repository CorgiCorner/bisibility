import { paymentQuote } from "@/components/action-payment/payment-test-fixture";
import { renderWithProjectRunsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { RankCheckRunPreview } from "@/lib/rank-check/runs/preview";
import { projectRunsPath } from "@/lib/routing/project-runs-path";
import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PreflightDialog, type PreflightDialogProps } from "./PreflightDialog";

const projectId = "prj_abcdefghijklmnopqrstuvwx";
const scope = {
  description: "Every tracked keyword in this project",
  equation: "248 keywords · 2 markets × 1 device = 496 targets",
  startLabel: "Start run",
  subtitle: "Nothing is sent to the provider until you start.",
  title: "Check all tracked keywords",
} as const;

const preview: RankCheckRunPreview = {
  payment: paymentQuote(),
  budget: {
    blocked: false,
    mode: "legacy",
    reason: null,
    remainingAfterCents: 1_602,
    spentCents: 3_100,
  } as RankCheckRunPreview["budget"],
  estimate: { costCents: 298, perTargetCents: 0.6, unknownCostTargets: 0 },
  excluded: [],
  executable: 248,
  expiresAt: "2099-09-03T12:00:00.000Z",
  keywordCount: 248,
  matched: 248,
  overlapRunCount: 0,
  overlaps: [],
  previewToken: "preview-token",
  selectionHash: "selection-hash",
  targetCount: 496,
};

function props(overrides: Partial<PreflightDialogProps> = {}): PreflightDialogProps {
  return {
    budgetHref: "/app/prj_story/settings#provider-usage",
    cancelRunAction: vi.fn(async () => undefined),
    duplicateRunHref: projectRunsPath("prj_story"),
    initialDepth: 20,
    initialPreview: preview,
    initialProviderId: "provider-dataforseo",
    integrationsHref: "/app/prj_story/providers",
    launchAction: vi.fn(async () => ({
      estimatedCostCents: 298,
      keywordCount: 248,
      publicId: "rcr_story",
      status: "queued" as const,
      targetCount: 496,
    })),
    onClose: vi.fn(),
    open: true,
    previewAction: vi.fn(async () => preview),
    projectId,
    providers: [
      { id: "provider-dataforseo", label: "DataForSEO", tooltip: "Your own key." },
      { id: "provider-serpapi", label: "SerpApi", tooltip: "Fallback provider." },
    ],
    scope,
    spec: { kind: "all", v: 1 },
    ...overrides,
  };
}

describe("PreflightDialog", () => {
  it("retries a lost launch response with the same idempotency key", async () => {
    const user = userEvent.setup();
    const launchAction = vi
      .fn()
      .mockRejectedValueOnce(new Error("Response lost"))
      .mockResolvedValue({
        estimatedCostCents: 298,
        keywordCount: 248,
        publicId: "rcr_story",
        status: "queued",
        targetCount: 496,
      });
    render(<PreflightDialog {...props({ launchAction })} />);
    await user.click(screen.getByRole("button", { name: /^Start run/ }));
    expect(screen.getByRole("radio", { name: /Top 50/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /^Start run/ }));
    expect(launchAction).toHaveBeenCalledTimes(2);
    expect(launchAction).toHaveBeenCalledWith(
      expect.objectContaining({
        previewToken: preview.previewToken,
        paymentOptionId: preview.payment?.option.id,
        acceptedPayment: { quoteToken: preview.payment?.quoteToken },
      }),
    );
    expect(launchAction.mock.calls[1]?.[0]).toEqual(launchAction.mock.calls[0]?.[0]);
  });

  it("says the quote is a maximum only when a check may read a keyword twice", () => {
    const note = /This is the most the run can cost\..*is read once more; most checks cost half\./;
    const { unmount } = render(<PreflightDialog {...props()} />);
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    unmount();
    render(
      <PreflightDialog
        {...props({
          initialPreview: { ...preview, estimate: { ...preview.estimate, maxReadsPerCheck: 2 } },
        })}
      />,
    );
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it("does not launch against an old estimate after a depth refresh fails", async () => {
    const user = userEvent.setup();
    const launchAction = vi.fn();
    render(
      <PreflightDialog
        {...props({ launchAction, previewAction: vi.fn().mockRejectedValue(new Error("offline")) })}
      />,
    );
    await user.click(screen.getByRole("radio", { name: /Top 50/ }));
    expect(screen.getByRole("button", { name: /^Start run/ })).toBeDisabled();
    expect(launchAction).not.toHaveBeenCalled();
  });

  it("sends only one launch for two form submissions before the response", async () => {
    const launchAction = vi.fn(() => new Promise<never>(() => {}));
    render(<PreflightDialog {...props({ launchAction })} />);
    const form = document.querySelector("form");
    if (!form) throw new Error("Missing form");
    await act(async () => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(launchAction).toHaveBeenCalledOnce();
  });

  it("blocks an empty server selection even without a budget block", () => {
    render(
      <PreflightDialog
        {...props({
          initialPreview: { ...preview, executable: 0, keywordCount: 0, targetCount: 0 },
        })}
      />,
    );
    expect(screen.getByRole("button", { name: /^Start run/ })).toBeDisabled();
  });

  it("plan criterion: renders one scope box", () => {
    render(<PreflightDialog {...props()} />);

    expect(screen.getAllByLabelText("Run scope")).toHaveLength(1);
    expect(screen.getByText(scope.equation)).toBeInTheDocument();
  });

  it("plan criterion: keeps a sticky footer with duration", () => {
    render(<PreflightDialog {...props()} />);

    const footer = document.querySelector("footer");
    expect(footer).not.toBeNull();
    expect(within(footer as HTMLElement).getByText("~9 min")).toBeInTheDocument();
  });

  it("plan criterion: labels the start action", () => {
    render(<PreflightDialog {...props()} />);

    expect(screen.getByRole("button", { name: /^Start run/ })).toBeEnabled();
  });

  it("plan criterion: renders the provider as a choice and refreshes the preview", async () => {
    const user = userEvent.setup();
    const previewAction = vi.fn(async () => preview);
    render(<PreflightDialog {...props({ previewAction })} />);

    await user.click(screen.getByRole("radio", { name: "SerpApi" }));

    expect(previewAction).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: "provider-serpapi" }),
    );
  });

  it.each([
    ["budget", "budget_exhausted", "Edit budget"],
    ["no provider", "no_provider", "Open Providers"],
    ["duplicate", "duplicate", "Open run"],
  ] as const)("plan criterion: blocks %s", (_label, reason, cta) => {
    render(
      <PreflightDialog
        {...props({
          initialPreview: { ...preview, budget: { ...preview.budget, blocked: true, reason } },
        })}
      />,
    );

    expect(screen.getByRole("button", { name: /^Start run/ })).toBeDisabled();
    expect(screen.getByRole("link", { name: cta })).toBeInTheDocument();
  });

  it("explains missing budgets without saying the monthly budget was reached", () => {
    render(
      <PreflightDialog
        {...props({
          initialPreview: {
            ...preview,
            budget: { ...preview.budget, blocked: true, reason: "budget_missing" },
          },
        })}
      />,
    );
    expect(screen.getAllByText(/project spending budget is missing/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/monthly budget.*reached/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Start run/ })).toBeDisabled();
  });

  it("blocks unresolved usage with reconciliation advice instead of budget advice", () => {
    render(
      <PreflightDialog
        {...props({
          initialPreview: {
            ...preview,
            budget: { ...preview.budget, blocked: true, reason: "usage_reconciliation_required" },
          },
        })}
      />,
    );
    expect(screen.getByRole("button", { name: /^Start run/ })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Open Providers" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit budget" })).not.toBeInTheDocument();
    expect(screen.getAllByText(/Review and reconcile the usage history/i).length).toBeGreaterThan(
      0,
    );
  });

  it("plan criterion: title mirrors the trigger and names the market scope", () => {
    render(<PreflightDialog {...props()} />);

    expect(screen.getByRole("heading", { name: /Check all tracked keywords/ })).toHaveTextContent(
      "Check all tracked keywordsNothing is sent to the provider until you start.",
    );
    expect(
      screen.getByText("248 keywords · 2 markets × 1 device = 496 targets"),
    ).toBeInTheDocument();
  });

  it("action wiring: calls the merged launch action with the current preview token", async () => {
    const user = userEvent.setup();
    const launchAction = vi.fn(async () => ({
      estimatedCostCents: 298,
      keywordCount: 248,
      publicId: "rcr_story",
      status: "queued" as const,
      targetCount: 496,
    }));
    const onClose = vi.fn();
    render(<PreflightDialog {...props({ launchAction, onClose })} />);

    await user.click(screen.getByRole("button", { name: /^Start run/ }));

    expect(launchAction).toHaveBeenCalledWith(
      expect.objectContaining({
        previewToken: "preview-token",
        projectId,
        spec: { kind: "all", v: 1 },
      }),
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("action wiring: re-signs the estimate when the launch reports a stale preview", async () => {
    const user = userEvent.setup();
    const refreshed = { ...preview, previewToken: "refreshed-token" };
    const previewAction = vi.fn(async () => refreshed);
    const launchAction = vi
      .fn()
      .mockResolvedValueOnce({
        code: "preview_mismatch",
        message: "Rank-check preview token mismatch.",
        status: "not_started",
      })
      .mockResolvedValueOnce({
        estimatedCostCents: 298,
        keywordCount: 248,
        publicId: "rcr_story",
        status: "queued",
        targetCount: 496,
      });
    const onClose = vi.fn();
    render(<PreflightDialog {...props({ launchAction, onClose, previewAction })} />);

    await user.click(screen.getByRole("button", { name: /^Start run/ }));

    expect(previewAction).toHaveBeenCalledOnce();
    expect(await screen.findByRole("alert")).toHaveTextContent("Run details changed");
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /^Start run/ }));

    expect(launchAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ previewToken: "refreshed-token" }),
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("launches an estimate requested without a provider without naming the quoted one", async () => {
    const user = userEvent.setup();
    const launchAction = vi.fn<PreflightDialogProps["launchAction"]>(async () => ({
      estimatedCostCents: 298,
      keywordCount: 248,
      publicId: "rcr_story",
      status: "queued",
      targetCount: 496,
    }));
    render(
      <PreflightDialog {...props({ initialProviderId: undefined, providers: [], launchAction })} />,
    );

    await user.click(screen.getByRole("button", { name: /^Start run/ }));

    expect(launchAction).toHaveBeenCalledOnce();
    expect(launchAction).toHaveBeenCalledWith(
      expect.objectContaining({
        providerId: undefined,
        paymentOptionId: preview.payment?.option.id,
      }),
    );
  });

  it("launches with the provider the refreshed estimate was requested for", async () => {
    const user = userEvent.setup();
    const previewAction = vi.fn<PreflightDialogProps["previewAction"]>(async () => preview);
    const launchAction = vi.fn<PreflightDialogProps["launchAction"]>(async () => ({
      estimatedCostCents: 298,
      keywordCount: 248,
      publicId: "rcr_story",
      status: "queued",
      targetCount: 496,
    }));
    render(
      <PreflightDialog
        {...props({ initialProviderId: undefined, providers: [], launchAction, previewAction })}
      />,
    );

    await user.click(screen.getByRole("radio", { name: /Top 50/ }));
    expect(previewAction).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: /^Start run/ }));

    expect(launchAction).toHaveBeenCalledOnce();
    expect(launchAction).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: previewAction.mock.calls[0]?.[0].providerId }),
    );
  });

  it("does not show an empty provider section when the payment options choose it", () => {
    render(<PreflightDialog {...props({ initialProviderId: undefined, providers: [] })} />);

    expect(screen.queryByText(/primary provider/i)).not.toBeInTheDocument();
  });

  describe("overlapping runs", () => {
    const runId = "rcr_abcdefghijklmnopqrstuvwx";
    const queued = {
      at: "2026-09-25T08:00:00.000Z",
      canCancel: true,
      keywordCount: 2,
      runId,
      status: "queued" as const,
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it("informs without blocking the start and links the other run", () => {
      render(
        <PreflightDialog
          {...props({ initialPreview: { ...preview, overlapRunCount: 1, overlaps: [queued] } })}
        />,
      );

      const notice = screen.getByRole("status", { name: "Already scheduled" });
      expect(notice).toHaveTextContent(
        "2 of these keywords are also in a run that is queued. Cancel that run, or keep both and pay twice for these positions.",
      );
      expect(within(notice).getByRole("link", { name: "Open run" })).toHaveAttribute(
        "href",
        `/app/${projectId}/runs/rank-checks/${runId}`,
      );
      expect(within(notice).getByRole("button", { name: "Cancel run" })).toBeEnabled();
      expect(screen.getByRole("button", { name: /^Start run/ })).toBeEnabled();
    });

    it("cancels the other run and refreshes the estimate", async () => {
      const user = userEvent.setup();
      const cancelRunAction = vi.fn(async () => undefined);
      const previewAction = vi.fn(async () => preview);
      render(
        <PreflightDialog
          {...props({
            cancelRunAction,
            initialPreview: { ...preview, overlapRunCount: 1, overlaps: [queued] },
            previewAction,
          })}
        />,
      );

      await user.click(screen.getByRole("button", { name: "Cancel run" }));

      expect(cancelRunAction).toHaveBeenCalledWith({ projectId, runId, status: "queued" });
      expect(previewAction).toHaveBeenCalledOnce();
      expect(screen.queryByRole("status", { name: "Already scheduled" })).not.toBeInTheDocument();
    });

    it("treats tomorrow's scheduled check as information while allowing a manual check now", async () => {
      vi.useFakeTimers({ now: new Date("2026-09-25T09:00:00.000Z"), toFake: ["Date"] });
      const launchAction = vi.fn().mockResolvedValue({
        estimatedCostCents: 298,
        keywordCount: 248,
        publicId: "rcr_cccccccccccccccccccccccc",
        status: "queued" as const,
        targetCount: 496,
      });
      const cancelRunAction = vi.fn();
      render(
        <PreflightDialog
          {...props({
            launchAction,
            cancelRunAction,
            initialPreview: {
              ...preview,
              overlapRunCount: 1,
              overlaps: [{ ...queued, at: "2026-09-26T07:00:00.000Z", status: "planned" }],
            },
          })}
        />,
      );
      const notice = screen.getByRole("status", { name: "Next scheduled check" });
      expect(notice).toHaveTextContent("tomorrow 07:00");
      expect(notice.querySelector("[data-status-chip-tone]")).toHaveAttribute(
        "data-status-chip-tone",
        "neutral",
      );
      expect(notice).not.toHaveTextContent("pay twice");
      expect(notice).not.toHaveTextContent("Cancel that run");
      expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /^Start run/ }));
      await vi.waitFor(() => expect(launchAction).toHaveBeenCalledOnce());
      expect(cancelRunAction).not.toHaveBeenCalled();
    });

    it("prioritizes an active overlap when future plans are listed first", () => {
      vi.useFakeTimers({ now: new Date("2026-09-25T09:00:00.000Z"), toFake: ["Date"] });
      render(
        <PreflightDialog
          {...props({
            initialPreview: {
              ...preview,
              overlapRunCount: 2,
              overlaps: [
                { ...queued, at: "2026-09-26T07:00:00.000Z", status: "planned" },
                {
                  ...queued,
                  runId: "rcr_bbbbbbbbbbbbbbbbbbbbbbbb",
                  status: "running",
                  canCancel: false,
                },
              ],
            },
          })}
        />,
      );
      const notice = screen.getByRole("status", { name: "Already scheduled" });
      expect(notice).toHaveTextContent("running");
      expect(notice).toHaveTextContent("Starting this run pays twice");
      expect(screen.queryByRole("status", { name: "Next scheduled check" })).toBeNull();
      expect(within(notice).getByRole("link", { name: "+1 more run" })).toBeVisible();
      expect(within(notice).getByRole("link", { name: "Open run" })).toHaveAttribute(
        "href",
        `/app/${projectId}/runs/rank-checks/rcr_bbbbbbbbbbbbbbbbbbbbbbbb`,
      );
    });

    it("names a future check neutrally and offers no cancel for a run already sending checks", () => {
      vi.useFakeTimers({ now: new Date("2026-09-25T09:00:00.000Z"), toFake: ["Date"] });
      const { unmount } = render(
        <PreflightDialog
          {...props({
            initialPreview: {
              ...preview,
              overlapRunCount: 1,
              overlaps: [{ ...queued, at: "2026-09-25T14:00:00.000Z", status: "planned" }],
            },
          })}
        />,
      );

      expect(screen.getByRole("status", { name: "Next scheduled check" })).toHaveTextContent(
        "2 of these keywords have a check planned for today 14:00. You can also check now.",
      );
      unmount();

      render(
        <PreflightDialog
          {...props({
            initialPreview: {
              ...preview,
              overlapRunCount: 3,
              overlaps: [{ ...queued, canCancel: false, keywordCount: 1, status: "running" }],
            },
          })}
        />,
      );

      const notice = screen.getByRole("status", { name: "Already scheduled" });
      expect(notice).toHaveTextContent(
        "1 of these keywords is also in a run that is running. Starting this run pays twice for these positions.",
      );
      expect(within(notice).queryByRole("button", { name: "Cancel run" })).not.toBeInTheDocument();
      expect(within(notice).getByRole("link", { name: "+2 more runs" })).toHaveAttribute(
        "href",
        `/app/${projectId}/runs`,
      );
    });
  });
});
