import { renderWithAlertMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type {
  AlertActionHandlers,
  AlertRuleView,
  AlertTargetOptions,
} from "@/lib/alerts/alert-data";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeAlertRule } from "./AlertsPageContent.fixtures";
import { NewRuleDrawer } from "./NewRuleDrawer";

vi.mock("@/components/ui/Button", () => ({
  Button: ({
    children,
    startIcon: _startIcon,
    variant: _variant,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement> & { startIcon?: ReactNode; variant?: string }) => (
    <button {...props}>{children}</button>
  ),
}));
vi.mock("@/components/ui/Checkbox", () => ({
  Checkbox: (props: InputHTMLAttributes<HTMLInputElement>) => <input type="checkbox" {...props} />,
}));
vi.mock("@/components/ui/ConfirmModal", () => ({
  ConfirmModal: () => null,
}));
vi.mock("@/components/ui/MenuSelect", () => ({
  MenuSelect: ({
    ariaLabel,
    onChange,
    options,
    triggerClassName,
    value,
  }: {
    ariaLabel: string;
    onChange: (value: string) => void;
    options: readonly { label: string; value: string }[];
    triggerClassName?: string;
    value: string;
  }) => (
    <select
      aria-label={ariaLabel}
      className={triggerClassName}
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));
vi.mock("@/components/ui/PasswordInput", () => ({
  PasswordInput: (props: InputHTMLAttributes<HTMLInputElement>) => (
    <input type="password" {...props} />
  ),
}));
vi.mock("@/components/ui/Sheet", () => ({
  Sheet: ({
    children,
    footer,
    open,
  }: {
    children: ReactNode;
    footer?: ReactNode;
    open: boolean;
  }) =>
    open ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/Tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
}));
const targets: AlertTargetOptions = { keywords: [], markets: [], members: [], tags: [] };

function renderDrawer(
  actions: Pick<AlertActionHandlers, "createAlertRuleAction" | "updateAlertRuleAction">,
  onClose = vi.fn(),
  targetOptions = targets,
  initialRule?: AlertRuleView,
) {
  render(
    <NewRuleDrawer
      actions={{
        deleteWebhookEndpointAction: vi.fn(),
        testWebhookEndpointAction: vi.fn(),
        upsertWebhookEndpointAction: vi.fn(),
        ...actions,
      }}
      canManageEndpoints
      initialRule={initialRule}
      onClose={onClose}
      open
      projectId="project_1"
      targets={targetOptions}
    />,
  );
  return onClose;
}

describe("NewRuleDrawer", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not offer AI Search when the rollout gate is closed", () => {
    renderDrawer({ createAlertRuleAction: vi.fn(), updateAlertRuleAction: vi.fn() }, vi.fn(), {
      ...targets,
      aiSearchProperties: ["sc-domain:example.com"],
      aiSearchRulesEnabled: false,
    } as AlertTargetOptions);
    expect(
      screen.queryByRole("option", { name: "AI Search metric change" }),
    ).not.toBeInTheDocument();
  });

  it("updates the default name and traffic unit until the user edits the name", async () => {
    const createAlertRuleAction = vi.fn().mockResolvedValue({ id: "rule_1" });
    renderDrawer({ createAlertRuleAction, updateAlertRuleAction: vi.fn() }, vi.fn(), {
      ...targets,
      aiSearchProperties: ["sc-domain:example.com"],
      aiSearchRulesEnabled: true,
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Condition" }), {
      target: { value: "ai_search_metric_change" },
    });
    const name = screen.getByRole("textbox", { name: "Rule name" });
    expect(name).toHaveValue("AI Search clicks dropped");
    expect(
      screen.getByRole("spinbutton", { name: "Minimum clicks in the earlier period" }),
    ).toHaveValue(200);
    fireEvent.change(screen.getByRole("combobox", { name: "Metric" }), {
      target: { value: "ctr" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Direction" }), {
      target: { value: "rise" },
    });
    expect(name).toHaveValue("AI Search CTR rose");
    expect(screen.getByRole("spinbutton", { name: "Threshold (%)" })).toHaveAttribute(
      "max",
      "1000",
    );
    fireEvent.change(name, { target: { value: "My CTR rule" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Metric" }), {
      target: { value: "impressions" },
    });
    expect(name).toHaveValue("My CTR rule");
    fireEvent.change(screen.getByRole("combobox", { name: "Comparison window" }), {
      target: { value: "28" },
    });
    fireEvent.change(
      screen.getByRole("spinbutton", { name: "Minimum impressions in the earlier period" }),
      { target: { value: "0" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));
    await waitFor(() =>
      expect(createAlertRuleAction).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "My CTR rule",
          metric: "impressions",
          direction: "rise",
          changePct: 25,
          windowDays: 28,
          minVolume: 0,
        }),
      ),
    );
  });

  it("marks the threshold field when switching a 300% rise to a drop", async () => {
    renderDrawer({ createAlertRuleAction: vi.fn(), updateAlertRuleAction: vi.fn() }, vi.fn(), {
      ...targets,
      aiSearchProperties: ["sc-domain:example.com"],
      aiSearchRulesEnabled: true,
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Condition" }), {
      target: { value: "ai_search_metric_change" },
    });
    const direction = screen.getByRole("combobox", { name: "Direction" });
    fireEvent.change(direction, { target: { value: "rise" } });
    const threshold = screen.getByRole("spinbutton", { name: "Threshold (%)" });
    fireEvent.change(threshold, { target: { value: "300" } });
    expect(threshold).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.change(direction, { target: { value: "drop" } });
    await waitFor(() => {
      expect(threshold).toHaveAttribute("aria-invalid", "true");
      expect(threshold).toHaveAccessibleDescription("Enter a whole percentage from 1 to 100.");
    });
    fireEvent.change(direction, { target: { value: "rise" } });
    await waitFor(() => expect(threshold).not.toHaveAttribute("aria-invalid", "true"));
  });

  it("shows and submits stored parameters for an existing rule", async () => {
    const updateAlertRuleAction = vi.fn().mockResolvedValue({ id: "rule_1" });
    const targetKey = "sc-domain:example.com";
    const params = {
      metric: "ctr",
      direction: "rise",
      changePct: 325,
      windowDays: 28,
      minVolume: 0,
    } as const;
    renderDrawer(
      { createAlertRuleAction: vi.fn(), updateAlertRuleAction },
      vi.fn(),
      {
        ...targets,
        aiSearchProperties: [targetKey],
        aiSearchRulesEnabled: true,
      },
      makeAlertRule({
        name: "Saved rule",
        changePct: params.changePct,
        aiSearchParams: params,
        targetKey,
        conditionType: "ai_search_metric_change",
        targetType: "search_property",
      }),
    );
    expect(screen.getByRole("combobox", { name: "Metric" })).toHaveValue("ctr");
    expect(screen.getByRole("combobox", { name: "Direction" })).toHaveValue("rise");
    expect(screen.getByRole("combobox", { name: "Comparison window" })).toHaveValue("28");
    expect(screen.getByRole("spinbutton", { name: "Threshold (%)" })).toHaveValue(325);
    fireEvent.click(screen.getByRole("button", { name: "Save and enable" }));
    await waitFor(() =>
      expect(updateAlertRuleAction).toHaveBeenCalledWith(
        expect.objectContaining({
          ...params,
          name: "Saved rule",
          targetKey,
        }),
      ),
    );
  });

  it("drops the previous condition's inputs when switching conditions", async () => {
    const createAlertRuleAction = vi.fn().mockResolvedValue({ id: "rule_1" });
    renderDrawer({ createAlertRuleAction, updateAlertRuleAction: vi.fn() });
    const condition = screen.getByRole("combobox", { name: "Condition" });
    fireEvent.change(condition, { target: { value: "competitor_overtake" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Competitor domain" }), {
      target: { value: "example.org" },
    });
    fireEvent.change(condition, { target: { value: "url_mismatch" } });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));
    await waitFor(() => expect(createAlertRuleAction).toHaveBeenCalledOnce());
    expect(createAlertRuleAction.mock.calls[0][0].competitorDomain).toBeNull();
    expect(createAlertRuleAction.mock.calls[0][0].topN).toBeNull();
  });

  it("uses the shared form geometry for the rule name and selectors", () => {
    renderDrawer({ createAlertRuleAction: vi.fn(), updateAlertRuleAction: vi.fn() });
    expect(screen.getByRole("textbox", { name: "Rule name" })).toHaveClass(
      "min-h-10",
      "px-[13px]",
      "py-[9px]",
      "text-ui-body",
    );
  });

  it("submits the valid default all-keywords rule", async () => {
    const createAlertRuleAction = vi.fn().mockResolvedValue({ id: "rule_1" });
    const onClose = renderDrawer({ createAlertRuleAction, updateAlertRuleAction: vi.fn() });

    fireEvent.change(screen.getByRole("textbox", { name: "Rule name" }), {
      target: { value: "alerts-test-default" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));

    await waitFor(() => expect(createAlertRuleAction).toHaveBeenCalledOnce());
    expect(createAlertRuleAction).toHaveBeenCalledWith(
      expect.objectContaining({
        conditionType: "exits_top_n",
        name: "alerts-test-default",
        severity: "urgent",
        targetIds: [],
        targetType: "all",
        template: "slipped",
        topN: 10,
      }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(routerMock.refresh).toHaveBeenCalledOnce();
  });

  it("reuses the request identity after an unknown create result", async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error("response lost"))
      .mockResolvedValue({ id: "rule_1" });
    renderDrawer({ createAlertRuleAction: create, updateAlertRuleAction: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));
    expect(
      await screen.findByText("Save status is unknown. Check the rule list or retry."),
    ).toBeInTheDocument();
    expect(routerMock.refresh).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create.mock.calls[0][0].requestId).toMatch(/^alr_[a-z][a-z0-9]{23}$/);
    expect(create.mock.calls[1][0].requestId).toBe(create.mock.calls[0][0].requestId);
  });

  it("keeps edits and shows the persisted rule when a create is replayed", async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error("response lost"))
      .mockResolvedValue({
        id: "alr_a00000000000000000000000",
        ok: true,
        persisted: {
          conditionType: "exits_top_n",
          name: "Slipped out of top 10",
          targetType: "all",
          topN: 10,
        },
        replayed: true,
      });
    const onClose = renderDrawer({ createAlertRuleAction: create, updateAlertRuleAction: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));
    expect(
      await screen.findByText("Save status is unknown. Check the rule list or retry."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Top N"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));

    expect(
      await screen.findByText("This rule was already created. Your edits are still here."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Top N")).toHaveValue(3);
    expect(screen.getByText("Saved rule").closest("section")).toHaveTextContent(
      "positions 1-10 to 11+",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(create.mock.calls[1][0]).toMatchObject({
      requestId: create.mock.calls[0][0].requestId,
      topN: 3,
    });
  });

  it("allows overriding the template severity before creating a rule", async () => {
    const createAlertRuleAction = vi.fn().mockResolvedValue({ id: "rule_1" });
    renderDrawer({ createAlertRuleAction, updateAlertRuleAction: vi.fn() });

    expect(screen.getByRole("combobox", { name: "Severity" })).toHaveValue("urgent");
    fireEvent.change(screen.getByRole("combobox", { name: "Severity" }), {
      target: { value: "warning" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));

    await waitFor(() =>
      expect(createAlertRuleAction).toHaveBeenCalledWith(
        expect.objectContaining({ severity: "warning" }),
      ),
    );
  });

  it("left-aligns the selected severity value between its dot and caret", () => {
    renderDrawer({ createAlertRuleAction: vi.fn(), updateAlertRuleAction: vi.fn() });

    expect(screen.getByRole("combobox", { name: "Severity" })).toHaveClass(
      "[&>span:nth-of-type(2)]:flex-1",
      "[&>span:nth-of-type(2)]:text-left",
    );
  });

  it("defaults to all markets and submits selected registry pairs", async () => {
    const createAlertRuleAction = vi.fn().mockResolvedValue({ id: "rule_1" });
    renderDrawer({ createAlertRuleAction, updateAlertRuleAction: vi.fn() }, vi.fn(), {
      ...targets,
      markets: [
        {
          canonicalKey: "ES@es",
          id: "pmkt_a00000000000000000000000",
          label: "Spain / Spanish",
        },
      ],
    });

    expect(screen.getByRole("button", { name: "All markets" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText(/Scope: All markets/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Spain / Spanish" }));
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));

    await waitFor(() =>
      expect(createAlertRuleAction).toHaveBeenCalledWith(
        expect.objectContaining({ marketIds: ["pmkt_a00000000000000000000000"] }),
      ),
    );
  });

  it("resets severity to the newly selected template default", () => {
    renderDrawer({ createAlertRuleAction: vi.fn(), updateAlertRuleAction: vi.fn() });

    fireEvent.change(screen.getByRole("combobox", { name: "Severity" }), {
      target: { value: "warning" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entered top 3" }));

    expect(screen.getByRole("combobox", { name: "Severity" })).toHaveValue("info");
  });

  it("uses the persisted severity when editing an existing rule", () => {
    const initialRule: AlertRuleView = {
      channels: [],
      changePct: null,
      conditionType: "enters_top_n",
      competitorDomain: null,
      dropPositions: null,
      enabled: true,
      firedThisWeek: 0,
      id: "alr_a00000000000000000000000",
      marketIds: [],
      name: "Top three",
      period: "each_check",
      recipientIds: [],
      scope: { labels: [], targetType: "all" },
      serpFeature: null,
      severity: "warning",
      status: "active",
      targetIds: [],
      targetType: "all",
      thresholdPosition: null,
      topN: 3,
    };
    renderDrawer(
      { createAlertRuleAction: vi.fn(), updateAlertRuleAction: vi.fn() },
      vi.fn(),
      targets,
      initialRule,
    );

    expect(screen.getByRole("combobox", { name: "Severity" })).toHaveValue("warning");
    expect(screen.getByRole("button", { name: "Save and enable" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save paused" })).toBeInTheDocument();
  });

  it("uses the full drawer width when scope has no target selector", () => {
    renderDrawer({ createAlertRuleAction: vi.fn(), updateAlertRuleAction: vi.fn() });

    expect(screen.getByRole("combobox", { name: "Scope" }).parentElement).toHaveClass(
      "sm:col-span-2",
    );
  });

  it("submits a webhook rule when the separate endpoint controls are blank", async () => {
    const createAlertRuleAction = vi.fn().mockResolvedValue({ id: "rule_1" });
    const onClose = renderDrawer(
      { createAlertRuleAction, updateAlertRuleAction: vi.fn() },
      vi.fn(),
      {
        ...targets,
        webhookEndpoints: [
          {
            description: null,
            enabled: true,
            id: "endpoint_1",
            url: "https://example.com/webhook",
          },
        ],
      },
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Rule name" }), {
      target: { value: "alerts-test-webhook" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Webhook" }));
    expect(screen.getByRole("textbox", { name: "Endpoint URL" })).toHaveValue("");
    expect(screen.getByLabelText("HMAC secret")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));

    await waitFor(() => expect(createAlertRuleAction).toHaveBeenCalledOnce());
    expect(createAlertRuleAction).toHaveBeenCalledWith(
      expect.objectContaining({ channels: ["webhook"], name: "alerts-test-webhook" }),
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps the drawer open and renders handled create errors", async () => {
    const createAlertRuleAction = vi.fn().mockResolvedValue({
      error:
        "Alert rule limit reached: a project can have at most 50 alert rules. Delete an existing rule before creating another.",
      ok: false,
    });
    const onClose = renderDrawer({ createAlertRuleAction, updateAlertRuleAction: vi.fn() });

    fireEvent.change(screen.getByRole("textbox", { name: "Rule name" }), {
      target: { value: "alerts-test-cap-51" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));

    expect(
      await screen.findByText(
        "Alert rule limit reached: a project can have at most 50 alert rules. Delete an existing rule before creating another.",
      ),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(routerMock.refresh).not.toHaveBeenCalled();
  });

  it("surfaces a field-specific validation error without calling the action", async () => {
    const createAlertRuleAction = vi.fn();
    renderDrawer({ createAlertRuleAction, updateAlertRuleAction: vi.fn() });

    fireEvent.change(screen.getByRole("textbox", { name: "Rule name" }), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create rule" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Name the rule.");
    expect(createAlertRuleAction).not.toHaveBeenCalled();
  });
});

it("previews the live condition thresholds and the selected market rather than template defaults", () => {
  const create = vi.fn();
  renderDrawer({ createAlertRuleAction: create, updateAlertRuleAction: vi.fn() }, vi.fn(), {
    ...targets,
    markets: [{ id: "pmkt_spain", canonicalKey: "ES@es", label: "Spain / Spanish" }],
  });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Top N" }), { target: { value: "20" } });
  fireEvent.click(screen.getByRole("button", { name: "Spain / Spanish" }));
  expect(screen.getByText(/positions 1-20 to 21\+/)).toHaveTextContent("Spain / Spanish");
  expect(screen.queryByText(/Google US Desktop/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Condition" }), {
    target: { value: "position_drop" },
  });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Drop positions" }), {
    target: { value: "8" },
  });
  expect(screen.getByText(/drops by 8 or more positions/)).toHaveTextContent("Spain / Spanish");
  expect(create).not.toHaveBeenCalled();
});
