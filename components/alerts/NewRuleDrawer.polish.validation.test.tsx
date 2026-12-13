import { mergeMessageCatalogs } from "@/i18n/catalog-contract";
import { renderWithFeatureMessages } from "@/i18n/test-support/render-with-feature-messages";
import type { AlertTargetOptions } from "@/lib/alerts/alert-data";
import projectAlertsPl from "@/messages/core/pl/project-alerts.json";
import sharedPl from "@/messages/core/pl/shared.json";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { AlertTemplateButtons } from "./AlertTemplateButtons";
import { NewRuleDrawer } from "./NewRuleDrawer";

const polishAlertMessages = mergeMessageCatalogs(sharedPl, projectAlertsPl);

vi.mock("@/components/ui/MenuSelect", () => ({
  MenuSelect: ({
    ariaDescribedBy,
    ariaInvalid,
    ariaLabel,
    onChange,
    options,
    value,
  }: {
    ariaDescribedBy?: string;
    ariaInvalid?: boolean;
    ariaLabel: string;
    onChange: (value: string) => void;
    options: readonly { label: string; value: string }[];
    value: string;
  }) => (
    <select
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      aria-label={ariaLabel}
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
  MenuMultiSelect: () => null,
}));
vi.mock("@/components/ui/Sheet", () => ({
  Sheet: ({
    children,
    footer,
    onClose,
    open,
  }: {
    children: ReactNode;
    footer: ReactNode;
    onClose: () => void;
    open: boolean;
  }) =>
    open ? (
      <div>
        <button type="button" onClick={onClose}>
          Zamknij panel
        </button>
        {children}
        {footer}
      </div>
    ) : null,
}));

const targets: AlertTargetOptions = {
  keywords: [{ id: "kw_1", label: "tickward" }],
  markets: [],
  members: [],
  tags: [],
};

const handlers = {
  createAlertRuleAction: vi.fn(),
  deleteWebhookEndpointAction: vi.fn(),
  testWebhookEndpointAction: vi.fn(),
  updateAlertRuleAction: vi.fn(),
  upsertWebhookEndpointAction: vi.fn(),
};

it("renders Polish template buttons and GSC requirement badge on pl locale", () => {
  renderWithFeatureMessages(
    <AlertTemplateButtons
      actions={handlers}
      canManage={false}
      gscConnected={false}
      gscInstallHref="/api/integrations/google/install?provider=gsc&projectId=prj_1"
      projectId="prj_1"
      targets={targets}
      templates={[
        { id: "positiondrop", label: "Dropped more than N positions", severity: "warning" },
        { id: "ctr", label: "CTR drop (GSC)", requirement: "Requires GSC", severity: "warning" },
      ]}
    />,
    { locale: "pl", messages: polishAlertMessages },
  );

  expect(screen.getByRole("button", { name: "Spadek o więcej niż N pozycji" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Spadek CTR (GSC)" })).toBeDisabled();
  expect(screen.getByRole("link", { name: "Wymaga GSC" })).toHaveAttribute(
    "href",
    "/api/integrations/google/install?provider=gsc&projectId=prj_1",
  );
});

it("renders Polish inline and summary validation errors for missing target and invalid bounds", async () => {
  const create = vi.fn();
  renderWithFeatureMessages(
    <NewRuleDrawer
      actions={{ ...handlers, createAlertRuleAction: create }}
      canManageEndpoints={false}
      onClose={vi.fn()}
      open
      projectId="project_1"
      targets={targets}
    />,
    { locale: "pl", messages: polishAlertMessages },
  );

  fireEvent.change(screen.getByRole("combobox", { name: "Zakres" }), {
    target: { value: "keyword" },
  });
  await waitFor(() =>
    expect(screen.getByText("Wybierz co najmniej jeden cel.")).toBeInTheDocument(),
  );

  fireEvent.click(screen.getByRole("button", { name: "Utwórz i wstrzymaj" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz co najmniej jeden cel."),
  );
  expect(create).not.toHaveBeenCalled();

  fireEvent.change(screen.getByRole("combobox", { name: "Zakres" }), {
    target: { value: "all" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Spadek CTR (GSC)" }));
  const ctrInput = screen.getByLabelText("Spadek CTR %");
  fireEvent.change(ctrInput, { target: { value: "101" } });
  await waitFor(() =>
    expect(screen.getByText("Spadek CTR nie może przekroczyć 100%.")).toBeInTheDocument(),
  );

  fireEvent.change(ctrInput, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Utwórz i wstrzymaj" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj procentowy spadek CTR."),
  );
  expect(create).not.toHaveBeenCalled();
});
