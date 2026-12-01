import type { MarketDefinitionProps } from "@/components/markets/blocks/MarketDefinition";
import { renderWithKeywordManagementMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { capacityNoticeSnapshot, publishCapacityNotice } from "@/lib/capacity/notice-store";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddKeywordDrawer } from "./AddKeywordDrawer";

vi.mock("@/lib/schedules/preview-client", async (original) => ({
  ...(await original<typeof import("@/lib/schedules/preview-client")>()),
  requestScheduleChangePreview: vi.fn(async () => ({
    requires_review: false,
    preview_token: null,
    expected_revision: "1",
    capacity: null,
    review_reasons: [],
    cost_before_cents: 0,
    cost_after_cents: 0,
    window_start: "2026-10-01T00:00:00.000Z",
  })),
}));

const { addKeywordsMatrix, createProjectMarket } = vi.hoisted(() => ({
  addKeywordsMatrix: vi.fn(async (_input: unknown) => ({ created: 1, keywords: [] })),
  createProjectMarket: vi.fn(async () => ({
    canonicalKey: "ES",
    countryCode: "ES",
    displayName: "All of Spain",
    keywordCount: 0,
    kind: "country" as const,
    languageCode: "es",
    languageLabel: "Spanish",
    publicId: "pmkt_es",
  })),
}));
vi.mock("@/lib/actions/keyword", () => ({ addKeywordsMatrix }));
vi.mock("@/lib/actions/project-market-create", () => ({ createProjectMarket }));
vi.mock("@/lib/actions/project-markets", () => ({
  addProjectMarkets: vi.fn(),
}));
// Validation variants seed the draft; the other flows exercise every real picker.
vi.mock("@/components/markets/blocks/MarketDefinition", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/markets/blocks/MarketDefinition")>();
  return {
    ...actual,
    MarketDefinition: (props: MarketDefinitionProps) => (
      <>
        <actual.MarketDefinition {...props} />
        <button
          onClick={() =>
            props.onChange({
              countryCode: "ES",
              customName: "Spain search",
              languageCode: "es",
              location: {
                canonicalKey: "ES",
                countryCode: "ES",
                displayName: "Spain",
                kind: "country",
              },
            })
          }
          type="button"
        >
          Complete definition
        </button>
      </>
    ),
  };
});

const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ data: [] }) }));
vi.stubGlobal("fetch", fetchMock);

afterEach(() => {
  addKeywordsMatrix.mockClear();
  createProjectMarket.mockClear();
  fetchMock.mockClear();
});

const scheduleId = `sch_${"a".repeat(24)}`;
const projectId = `prj_${"b".repeat(24)}`;

const marketCreation = {
  registry: [],
  schedules: [{ frequency: "weekly", id: scheduleId, name: "Weekly Monday" }],
  sources: [],
};

function setupUser() {
  return userEvent.setup({ delay: null, pointerEventsCheck: 0 });
}

async function openMarketStep() {
  const firstMarket = screen.queryByRole("button", { name: "New market" });
  if (firstMarket) {
    fireEvent.click(firstMarket);
    return;
  }
  fireEvent.click(screen.getByRole("button", { name: "Markets" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "New market" }));
}

function clickControl(name: string, role: "button" | "menuitem" | "radio" = "button") {
  act(() => {
    fireEvent.click(screen.getByRole(role, { name }));
  });
}

async function completeDefinition() {
  clickControl("Country");
  clickControl("Spain", "menuitem");
  clickControl("Language");
  clickControl("Spanish", "menuitem");
  clickControl("Location");
  clickControl("Spain (Country)", "menuitem");
  act(() => {
    fireEvent.change(screen.getByLabelText("Custom name (optional)"), {
      target: { value: "Spain search" },
    });
  });
  clickControl("Devices");
  clickControl("Desktop", "menuitem");
  clickControl("Start empty", "radio");
}

function seedDefinition() {
  clickControl("Complete definition");
  clickControl("Devices");
  clickControl("Desktop", "menuitem");
  clickControl("Start empty", "radio");
}

const projectMarkets = {
  markets: [
    {
      canonicalKey: "US",
      countryCode: "US",
      displayName: "United States",
      id: "pmkt_us",
      languageCode: "en",
      languageLabel: "English",
      monthlyCostCents: 30,
      researchAvailable: true,
      status: "active" as const,
    },
  ],
  maxMarkets: 5,
  monthlyCostCents: 30,
  perMarketChecks: 1,
  projectId,
};

function renderDrawer(props: Partial<ComponentProps<typeof AddKeywordDrawer>> = {}) {
  const addKeywordsAction = vi.fn(async () => ({ created: 1, keywords: [] }));
  const onClose = vi.fn();

  const view = render(
    <AddKeywordDrawer
      addKeywordsAction={addKeywordsAction}
      onClose={onClose}
      open
      projectId={projectId}
      projectMarkets={projectMarkets}
      {...props}
    />,
  );

  return { ...view, addKeywordsAction, onClose };
}

function addKeywordForm() {
  const form = document.querySelector<HTMLFormElement>("form#add-keyword-form");
  if (!form) throw new Error("Add keyword form was not rendered.");
  return form;
}

it("uses field geometry for every single-line input and method tabs", () => {
  renderDrawer({
    tagSuggestions: ["Product"],
    projectMarkets: { ...projectMarkets, marketCreation },
  });
  const target = addKeywordForm().querySelector('input[name="targetUrl"]');
  expect.soft(target).toHaveClass("min-h-10", "max-sm:min-h-11");
  expect.soft(target?.parentElement).toHaveClass("ring-1", "ring-inset", "ring-border-control");
  expect.soft(target).toHaveClass("border-0");
  for (const name of ["topic", "intent"]) {
    const input = addKeywordForm().querySelector(`input[name="${name}"]`);
    expect.soft(input).toHaveClass("min-h-10", "max-sm:min-h-11");
  }
  expect
    .soft(screen.getByRole("button", { name: "Markets" }))
    .toHaveClass("min-h-10", "max-sm:min-h-11");
  expect
    .soft(screen.getByRole("button", { name: "Product" }))
    .toHaveAttribute("data-size", "input");
  expect.soft(document.getElementById("add-tags-input")).toHaveClass("min-h-10", "max-sm:min-h-11");
  const method = screen.getByRole("radio", { name: "Manual" }).closest("fieldset");
  expect.soft(method?.firstElementChild).toHaveClass("min-h-10", "max-sm:min-h-11");
  expect
    .soft(screen.getByRole("radio", { name: "Manual" }).nextElementSibling)
    .toHaveClass("whitespace-nowrap");
});

it("keeps the field-sized primary content-width on desktop and full-width only on mobile", () => {
  renderDrawer();
  const submit = screen.getByRole("button", { name: "Add keywords" });
  expect.soft(submit).toHaveAttribute("data-size", "input");
  expect.soft(submit).toHaveClass("w-full", "sm:w-auto");
  expect.soft(submit).not.toHaveStyle({ flex: "1" });
  expect.soft(submit.parentElement).toHaveClass("sm:w-auto", "sm:flex-none");
  expect.soft(submit.parentElement?.parentElement).toHaveClass("justify-end");
});

describe("AddKeywordDrawer", () => {
  it("uses the field SegmentedControl for Manual and API", () => {
    renderDrawer();
    const selected = screen.getByRole("radio", { name: "Manual" });
    expect(selected).toBeChecked();
    expect(selected.parentElement?.parentElement).toHaveClass(
      "inline-flex",
      "min-h-10",
      "max-sm:min-h-11",
      "bg-transparent",
      "border-border-control",
    );
    expect(selected.nextElementSibling).toHaveClass("bg-bg-sunken", "border-border");
    expect(screen.queryByRole("radio", { name: "CSV" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "API" }));
    expect(screen.getByRole("radio", { name: "API" })).toBeChecked();
    expect(selected).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "API" }).nextElementSibling).toHaveClass(
      "bg-bg-sunken",
      "border-border",
    );
  });

  it("keeps add disabled until at least one keyword is entered", () => {
    renderDrawer();
    const submit = screen.getByRole("button", { name: "Add keywords" });
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect(addKeywordsMatrix).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "   \n  " } });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });
    expect(submit).toBeEnabled();
  });

  it("uses compact placeholder typography for custom keyword drawer inputs", () => {
    renderDrawer();

    expect(screen.getByLabelText("Target URL")).toHaveClass(
      "placeholder:text-[12px]",
      "placeholder:leading-4",
      "placeholder:text-fg-muted",
    );
    expect(screen.getByLabelText("Tags")).toHaveClass(
      "placeholder:text-[12px]",
      "placeholder:leading-4",
      "placeholder:text-fg-muted",
    );
  });

  it("keeps the submit tooltip wrapper on one line", () => {
    renderDrawer();

    expect(screen.getByRole("button", { name: "Add keywords" }).parentElement).toHaveClass(
      "inline-flex",
      "flex-1",
      "whitespace-nowrap",
    );
  });

  it("marks required fields instead of optional ones", () => {
    renderDrawer();

    expect(screen.getAllByText("Required")).toHaveLength(2);
    expect(screen.getByText("Keywords").nextElementSibling).toHaveTextContent("Required");
    expect(screen.getByLabelText("Keywords")).toHaveAttribute("aria-required", "true");
    expect(screen.getByLabelText("Markets")).toBeVisible();
    expect(screen.getByText("Devices").nextElementSibling).toHaveTextContent("Required");
    expect(screen.queryByText("Optional")).not.toBeInTheDocument();
  });

  it("offers manual checks before any keywords or schedules exist", () => {
    renderDrawer();
    expect(screen.getByRole("button", { name: "Schedule" })).toHaveTextContent("Manual");
    expect(screen.getByText("Checks run only when you start them.")).toBeVisible();
    expect(screen.queryByRole("switch", { name: "Pause schedule" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers no nested market step when the project sends no creation catalogue", () => {
    renderDrawer();

    fireEvent.click(screen.getByRole("button", { name: "Markets" }));
    expect(screen.queryByRole("menuitem", { name: "New market" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Country" })).not.toBeInTheDocument();
  });

  it("assigns a schedule instead of a pause switch and orders the tracking controls", () => {
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });

    expect(screen.queryByRole("switch", { name: "Pause schedule" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Schedule" })).toHaveTextContent("Manual");
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });

    const schedule = screen.getByRole("button", { name: "Schedule" });
    const devices = screen.getByRole("button", { name: "Mobile" });
    expect(screen.queryByText(/per scheduled run/)).not.toBeInTheDocument();
    const target = screen.getByLabelText("Target URL");
    expect(devices.compareDocumentPosition(schedule)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(schedule.compareDocumentPosition(target)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("swaps the drawer body for a nested market step and restores the selection on Back", async () => {
    const user = setupUser();
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });

    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });
    await openMarketStep();

    expect(screen.getAllByRole("heading", { name: "New market" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Country" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Keywords" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Default devices" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to keywords" }));

    expect(screen.getAllByRole("heading", { name: "Add keywords" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Markets" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Markets" })).toHaveTextContent(
      "United States / English",
    );
    expect(screen.getByRole("button", { name: "Desktop" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Keywords")).toHaveValue("rank tracker");
  });

  it("reports what the nested step still needs and creates nothing while it is incomplete", async () => {
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
    await openMarketStep();

    expect(screen.getByRole("button", { name: "Devices" })).toBeVisible();
    for (const name of ["Copy from market", "Paste keywords", "Start empty"]) {
      expect(screen.getByRole("radio", { name })).not.toBeChecked();
    }
    expect(screen.getByRole("button", { name: "Create market" })).toBeDisabled();
    clickControl("Country");
    clickControl("Spain", "menuitem");
    expect(screen.getByRole("button", { name: "Create market" })).toBeDisabled();

    clickControl("Language");
    clickControl("Spanish", "menuitem");
    clickControl("Location");
    clickControl("Spain (Country)", "menuitem");
    act(() => {
      fireEvent.change(screen.getByLabelText("Custom name (optional)"), {
        target: { value: "Spain search" },
      });
    });

    expect(screen.getByRole("button", { name: "Create market" })).toBeDisabled();
    clickControl("Devices");
    clickControl("Mobile", "menuitem");
    expect(screen.getByRole("button", { name: "Create market" })).toBeDisabled();
    clickControl("Start empty", "radio");
    expect(screen.getByRole("button", { name: "Create market" })).toBeEnabled();
    expect(createProjectMarket).not.toHaveBeenCalled();
  });

  it("creates the market through the project action and selects it for these keywords", async () => {
    const user = setupUser();
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
    await openMarketStep();
    await completeDefinition();

    await user.click(screen.getByRole("button", { name: "Create market" }));

    await waitFor(() => expect(createProjectMarket).toHaveBeenCalledOnce());
    expect(createProjectMarket).toHaveBeenCalledWith({
      canonicalKey: "ES",
      countryCode: "ES",
      devices: ["desktop"],
      kind: "country",
      languageCode: "es",
      method: { kind: "empty" },
      name: "Spain search",
      projectId,
      schedule: null,
    });
    const marketPicker = await screen.findByRole("button", { name: "Markets" });
    expect(marketPicker).toHaveTextContent("2 markets selected");
    fireEvent.click(marketPicker);
    expect(
      screen.getByRole("menuitemcheckbox", { name: "All of Spain / Spanish" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("refuses a market name the server would reject rather than masking the failure", async () => {
    const user = setupUser();
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
    await openMarketStep();
    seedDefinition();
    fireEvent.change(screen.getByLabelText("Custom name (optional)"), {
      target: { value: "a".repeat(121) },
    });

    await user.click(screen.getByRole("button", { name: "Create market" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Market names are 120 characters or fewer.",
    );
    expect(createProjectMarket).not.toHaveBeenCalled();
  });

  it("surfaces a duplicate market without adding a chip", async () => {
    const user = setupUser();
    createProjectMarket.mockRejectedValueOnce(
      new Error("This location is already tracked by the project."),
    );
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
    await openMarketStep();
    seedDefinition();

    await user.click(screen.getByRole("button", { name: "Create market" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This location is already tracked by the project.",
    );
    expect(screen.queryByRole("button", { name: "Markets" })).not.toBeInTheDocument();
  });

  it("counts targets without treating a project-wide unit price as the selected schedule price", async () => {
    const user = setupUser();
    renderDrawer({
      costContext: { costPerCheckCents: 25 } as never,
      projectMarkets: { ...projectMarkets, marketCreation },
    });
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });

    await user.click(screen.getByRole("button", { name: "Schedule" }));
    await user.click(screen.getByRole("menuitem", { name: "Weekly Monday" }));

    expect(screen.getByText("1 keyword · 1 check per run.")).toBeVisible();
  });

  it("states no price when the project has no cost per check", async () => {
    const user = setupUser();
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });

    await user.click(screen.getByRole("button", { name: "Schedule" }));
    await user.click(screen.getByRole("menuitem", { name: "Weekly Monday" }));

    expect(screen.getByText("1 keyword · 1 check per run.")).toBeVisible();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });

  it("counts one keyword on two devices as one keyword and two checks", async () => {
    const user = setupUser();
    renderDrawer({
      costContext: { costPerCheckCents: 25 } as never,
      initialDevices: ["desktop", "mobile"],
      projectMarkets: { ...projectMarkets, marketCreation },
    });
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });

    await user.click(screen.getByRole("button", { name: "Schedule" }));
    await user.click(screen.getByRole("menuitem", { name: "Weekly Monday" }));

    expect(screen.getByText("1 keyword · 2 checks per run.")).toBeVisible();
  });

  it("submits the assigned schedule with the created keyword rows", async () => {
    const user = setupUser();
    renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });

    await user.click(screen.getByRole("button", { name: "Schedule" }));
    await user.click(screen.getByRole("menuitem", { name: "Weekly Monday" }));
    await user.click(screen.getByRole("button", { name: "Add keywords" }));

    await waitFor(() => expect(addKeywordsMatrix).toHaveBeenCalledOnce());
    expect(addKeywordsMatrix).toHaveBeenCalledWith(
      expect.objectContaining({
        checkScheduleId: scheduleId,
        locations: [{ locationKey: "US" }],
      }),
    );
  });

  it("keeps the typed target URL on every market the submission creates", async () => {
    const user = setupUser();
    renderDrawer({
      initialMarketKeys: ["ES"],
      projectMarkets: {
        ...projectMarkets,
        markets: [
          ...projectMarkets.markets,
          {
            canonicalKey: "ES",
            countryCode: "ES",
            displayName: "All of Spain",
            id: "pmkt_es",
            languageCode: "es",
            languageLabel: "Spanish",
            monthlyCostCents: 30,
            researchAvailable: true,
            status: "active" as const,
          },
        ],
      },
    });
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });
    fireEvent.change(screen.getByLabelText("Target URL"), {
      target: { value: "https://example.com/page" },
    });

    // The reader leaves the market the drawer opened on and tracks another one instead.
    await user.click(screen.getByRole("button", { name: "Markets" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "All of Spain / Spanish" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "United States / English" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Add keywords" }));

    await waitFor(() => expect(addKeywordsMatrix).toHaveBeenCalledOnce());
    expect(addKeywordsMatrix).toHaveBeenCalledWith(
      expect.objectContaining({
        locations: [{ locationKey: "US" }],
        targetUrl: "https://example.com/page",
      }),
    );
    // A default market key the selection no longer contains makes the server drop the URL from
    // every row it creates, so the drawer must not send one.
    expect(addKeywordsMatrix).toHaveBeenCalledWith(
      expect.not.objectContaining({ defaultLocationKey: expect.anything() }),
    );
  });

  it("uses supplied initial devices for the target matrix", () => {
    renderDrawer({ initialDevices: ["mobile"] });

    expect(screen.getByRole("button", { name: "Desktop" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "Mobile" })).toHaveAttribute("aria-pressed", "true");
  });

  it("blocks manual submission until at least one active market is selected", () => {
    renderDrawer();
    fireEvent.change(screen.getByLabelText("Keywords"), {
      target: { value: "rank tracker" },
    });
    const submit = screen.getByRole("button", { name: "Add keywords" });
    expect(submit).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Markets" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "United States / English" }));

    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect(addKeywordsMatrix).not.toHaveBeenCalled();
  });

  it("appends existing project tags", () => {
    renderDrawer({ tagSuggestions: ["Product", "Docs"] });

    expect(screen.getByText("In project")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Product" }));

    expect(screen.getByLabelText("Tags")).toHaveValue("Product");
  });

  it("hides project tags when the project has none", () => {
    renderDrawer();

    expect(screen.queryByText("In project")).not.toBeInTheDocument();
  });

  it("keeps a stable CTA and explicitly creates manual keywords", async () => {
    renderDrawer();
    fireEvent.change(screen.getByLabelText("Keywords"), {
      target: { value: "first keyword\nsecond keyword" },
    });
    expect(screen.getByRole("button", { name: "Add keywords" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add keywords" }));
    await waitFor(() => expect(addKeywordsMatrix).toHaveBeenCalledOnce());
    expect(addKeywordsMatrix.mock.calls[0]?.[0]).toMatchObject({
      schedule: { frequency: "manual" },
    });
    expect(addKeywordsMatrix.mock.calls[0]?.[0]).not.toHaveProperty("checkScheduleId");
  });

  it("opens duplicate-aware CSV review from the CTA before submitting", async () => {
    const { addKeywordsAction } = renderDrawer({
      existingKeywords: [{ device: "desktop", keyword: "rank tracker", locationKey: "US" }],
      initialTab: "csv",
    });

    fireEvent.change(screen.getByLabelText("Paste CSV"), {
      target: { value: "rank tracker" },
    });
    fireEvent.click(screen.getByRole("button", { name: /review keywords/i }));

    expect(await screen.findByRole("heading", { name: "Review keywords" })).toBeInTheDocument();
    expect(screen.getByText("Already tracked - will be skipped")).toBeInTheDocument();
    expect(addKeywordsAction).not.toHaveBeenCalled();
  });

  it("routes native CSV submits into review before saving", async () => {
    const { addKeywordsAction } = renderDrawer({
      initialTab: "csv",
    });

    fireEvent.change(screen.getByLabelText("Paste CSV"), {
      target: { value: "rank tracker" },
    });
    fireEvent.submit(addKeywordForm());

    expect(await screen.findByRole("heading", { name: "Review keywords" })).toBeInTheDocument();
    expect(addKeywordsAction).not.toHaveBeenCalled();
  });

  it.each([
    [
      "semicolon",
      "keyword;target_url;tags;country;device\nrank tracker;/rank;Core;US;desktop",
      "This CSV uses an unsupported delimiter. Export it as comma-separated CSV and try again.",
    ],
    [
      "tab",
      "keyword\ttarget_url\ttags\tcountry\tdevice\nrank tracker\t/rank\tCore\tUS\tdesktop",
      "This CSV uses an unsupported delimiter. Export it as comma-separated CSV and try again.",
    ],
  ])("shows %s CSV parser guidance and blocks review", async (_separator, csv, message) => {
    const { addKeywordsAction } = renderDrawer({ initialTab: "csv" });

    fireEvent.change(screen.getByLabelText("Paste CSV"), { target: { value: csv } });
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("0 keywords parsed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /review keywords/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /review keywords/i }));
    expect(screen.queryByRole("heading", { name: "Review keywords" })).not.toBeInTheDocument();
    expect(addKeywordsAction).not.toHaveBeenCalled();
  });

  it("submits per-row CSV country, device, tags, and target URL", async () => {
    const { addKeywordsAction } = renderDrawer({
      defaultDevice: "desktop",
      defaultLocation: "United States",
      initialTab: "csv",
    });

    fireEvent.change(screen.getByLabelText("Paste CSV"), {
      target: {
        value:
          'keyword,target_url,tags,country,device\nrank tracker,/rank,"Core; Product",GB,mobile',
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /review keywords/i }));
    await screen.findByRole("heading", { name: "Review keywords" });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(addKeywordsAction).toHaveBeenCalledTimes(1));
    expect(addKeywordsAction).toHaveBeenCalledWith({
      projectId,
      rows: [
        expect.objectContaining({
          city: null,
          device: "mobile",
          keyword: "rank tracker",
          location: "United Kingdom",
          tags: ["Core", "Product"],
          targetUrl: "/rank",
        }),
      ],
      schedule: expect.objectContaining({ frequency: "manual" }),
    });
  });

  it("shows row-level CSV validation for invalid device and country values", async () => {
    const { addKeywordsAction } = renderDrawer({ initialTab: "csv" });

    fireEvent.change(screen.getByLabelText("Paste CSV"), {
      target: {
        value: "keyword,country,device\nbad device,US,tablet\nbad country,ZZ,desktop",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /review keywords/i }));

    expect(await screen.findByText("Row 2: Use desktop or mobile for device.")).toBeInTheDocument();
    expect(screen.getByText("Row 3: Choose a supported SERP country.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    expect(addKeywordsAction).not.toHaveBeenCalled();
  });

  it("keeps malformed CSV out of the native submit path", async () => {
    const { addKeywordsAction } = renderDrawer({ initialTab: "csv" });

    fireEvent.change(screen.getByLabelText("Paste CSV"), {
      target: { value: 'keyword,target_url\nrank tracker,"/rank' },
    });

    expect(
      await screen.findByText("The CSV file is malformed. Check quoted fields and try again."),
    ).toBeInTheDocument();
    expect(screen.getByText("0 keywords parsed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /review keywords/i })).toBeDisabled();

    fireEvent.submit(addKeywordForm());

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByRole("heading", { name: "Review keywords" })).not.toBeInTheDocument();
    expect(addKeywordsAction).not.toHaveBeenCalled();
  });

  it("does not let a hidden CSV error disable manual keyword submission", async () => {
    renderDrawer({ initialTab: "csv" });
    fireEvent.change(screen.getByLabelText("Paste CSV"), {
      target: { value: "keyword;country\nrank tracker;US" },
    });
    expect(screen.getByRole("button", { name: /review keywords/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("radio", { name: "Manual" }));
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "rank tracker" } });
    const submit = screen.getByRole("button", { name: "Add keywords" });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() => expect(addKeywordsMatrix).toHaveBeenCalledOnce());
  });

  it("keeps CSV self-contained without extra market or device controls", () => {
    renderDrawer({ initialTab: "csv" });

    expect(
      screen.getByText("keyword, target_url, tags, country, language, device"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Markets")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desktop" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mobile" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /location/i })).not.toBeInTheDocument();
    expect(
      screen.queryByText("0 keywords x 1 market x 1 device = 0 checks per run for this keyword."),
    ).not.toBeInTheDocument();
  });

  it("reports created keywords with a localized safe location warning", async () => {
    const onAdded = vi.fn();
    renderDrawer({
      initialKeyword: "rank tracker",
      onAdded,
    });
    addKeywordsMatrix.mockResolvedValue({
      created: 1,
      keywords: [{ publicId: "kw_1", text: "rank tracker" }],
      warning: "Austin was not found; tracking United States instead.",
    } as never);

    fireEvent.click(screen.getByRole("button", { name: "Add keywords" }));

    await waitFor(() => expect(addKeywordsMatrix).toHaveBeenCalledOnce());
    expect(onAdded).toHaveBeenCalledWith([{ publicId: "kw_1", text: "rank tracker" }], {
      locationKeys: ["US"],
    });
    expect(
      screen.getByText("The selected location was tracked at country level."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Austin was not found; tracking United States instead."),
    ).not.toBeInTheDocument();
  });
});

it("preselects a paused market opened for preparation and saves its keywords", async () => {
  const user = setupUser();
  renderDrawer({
    initialMarketKeys: ["US"],
    projectMarkets: {
      ...projectMarkets,
      markets: [{ ...projectMarkets.markets[0], status: "paused" }],
    },
  });
  expect(screen.getByRole("button", { name: "Markets" })).toHaveTextContent(
    "United States / English",
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "They will not be checked until those markets are resumed",
  );
  fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "launch keyword" } });
  await user.click(screen.getByRole("button", { name: "Add keywords" }));
  await waitFor(() => expect(addKeywordsMatrix).toHaveBeenCalledOnce());
  expect(addKeywordsMatrix).toHaveBeenCalledWith(
    expect.objectContaining({ locations: [{ locationKey: "US" }], keywords: ["launch keyword"] }),
  );
});
it("requires creating a market before the first manual keyword can be saved", async () => {
  renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation, markets: [] } });
  fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "first keyword" } });
  expect(screen.getByRole("button", { name: "Add keywords" })).toBeDisabled();
  expect(screen.getByText(/Start with a market: choose a country/)).toBeVisible();
  expect(screen.getByRole("button", { name: "New market" })).toBeEnabled();
});

it("creates the first country-wide market without requiring an optional custom name", async () => {
  const user = setupUser();
  renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation, markets: [] } });
  await openMarketStep();
  await user.click(screen.getByRole("button", { name: "Country" }));
  await user.click(screen.getByRole("menuitem", { name: "Spain" }));
  await user.click(screen.getByRole("button", { name: "Language" }));
  await user.click(screen.getByRole("menuitem", { name: "Spanish" }));
  await user.click(screen.getByRole("button", { name: "Devices" }));
  await user.click(screen.getByRole("menuitem", { name: "Desktop" }));
  await user.click(screen.getByRole("radio", { name: "Start empty" }));
  await user.click(screen.getByRole("button", { name: "Create market" }));
  await waitFor(() => expect(createProjectMarket).toHaveBeenCalledOnce());
  expect(createProjectMarket).toHaveBeenCalledWith(
    expect.objectContaining({ canonicalKey: "ES", name: "" }),
  );
  expect(await screen.findByRole("button", { name: "Markets" })).toHaveTextContent(
    "All of Spain / Spanish",
  );
});

it("keeps one drawer and all keyword and market drafts across the schedule Back path", async () => {
  const user = setupUser();
  renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
  const drawer = screen.getByRole("dialog");
  fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "original keyword" } });
  fireEvent.change(screen.getByLabelText("Target URL"), { target: { value: "/original" } });
  fireEvent.change(screen.getByLabelText("Tags"), { target: { value: "Launch" } });
  await openMarketStep();
  await completeDefinition();
  await user.click(screen.getByRole("radio", { name: "Paste keywords" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Paste keywords" }), {
    target: { value: "market keyword" },
  });
  await user.click(screen.getByRole("button", { name: "New schedule" }));
  expect(screen.getByRole("dialog")).toBe(drawer);
  expect(screen.getByRole("heading", { name: "New schedule" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Save schedule" })).toBeVisible();
  const back = screen.getByRole("button", { name: "Back to market" });
  expect(back.closest("header")).toContainElement(
    screen.getByRole("heading", { name: "New schedule" }),
  );
  expect(back).not.toHaveTextContent("Back to market");
  await user.click(back);
  expect(screen.getByRole("dialog")).toBe(drawer);
  expect(screen.getByRole("textbox", { name: "Paste keywords" })).toHaveValue("market keyword");
  expect(screen.getByRole("button", { name: "Devices" })).toHaveTextContent("Desktop");
  expect(screen.getByLabelText("Custom name (optional)")).toHaveValue("Spain search");
  await user.click(screen.getByRole("button", { name: "Back to keywords" }));
  expect(screen.getByRole("dialog")).toBe(drawer);
  expect(screen.getByLabelText("Keywords")).toHaveValue("original keyword");
  expect(screen.getByLabelText("Target URL")).toHaveValue("/original");
  expect(screen.getByLabelText("Tags")).toHaveValue("Launch");
  expect(createProjectMarket).not.toHaveBeenCalled();
});

it("saves a schedule inside the market creator, creates pasted keywords and selects the market", async () => {
  const user = setupUser();
  const createdScheduleId = `sch_${"s".repeat(24)}`;
  renderDrawer({ projectMarkets: { ...projectMarkets, marketCreation } });
  fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "original keyword" } });
  await openMarketStep();
  await completeDefinition();
  await user.click(screen.getByRole("radio", { name: "Paste keywords" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Paste keywords" }), {
    target: { value: "market keyword" },
  });
  await user.click(screen.getByRole("button", { name: "New schedule" }));
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ data: { publicId: createdScheduleId } }),
  } as never);
  await user.click(screen.getByRole("button", { name: "Save schedule" }));
  expect(await screen.findByRole("heading", { name: "New market" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Schedule" })).toHaveTextContent("Daily 06:00");
  await user.click(screen.getByRole("button", { name: "Create market" }));
  await waitFor(() => expect(createProjectMarket).toHaveBeenCalledOnce());
  expect(createProjectMarket).toHaveBeenCalledWith(
    expect.objectContaining({
      method: { kind: "paste", text: "market keyword" },
      schedule: { kind: "existing", scheduleId: createdScheduleId },
      devices: ["desktop"],
    }),
  );
  expect(screen.getByLabelText("Keywords")).toHaveValue("original keyword");
  expect(screen.getByRole("button", { name: "Markets" })).toHaveTextContent("2 markets selected");
  await user.click(screen.getByRole("button", { name: "Schedule" }));
  expect(screen.getByRole("menuitem", { name: "Daily 06:00" })).toBeVisible();
});

it("copies from the same market sources with an explicitly chosen schedule and devices", async () => {
  const user = setupUser();
  const sourceId = `pmkt_${"m".repeat(24)}`;
  renderDrawer({
    projectMarkets: {
      ...projectMarkets,
      marketCreation: {
        ...marketCreation,
        sources: [{ id: sourceId, keywordCount: 4, name: "US core" }],
      },
    },
  });
  await openMarketStep();
  await completeDefinition();
  await user.click(screen.getByRole("button", { name: "Devices" }));
  await user.click(screen.getByRole("menuitem", { name: "Both" }));
  await user.click(screen.getByRole("radio", { name: "Copy from market" }));
  await user.click(screen.getByRole("button", { name: "Copy from" }));
  await user.click(screen.getByRole("menuitem", { name: "US core - Keywords: 4 (largest)" }));
  expect(screen.getByText("8 prospective keywords")).toBeVisible();
  expect(screen.getByRole("button", { name: "Schedule" })).toHaveTextContent("Manual");
  await user.click(screen.getByRole("button", { name: "Schedule" }));
  await user.click(screen.getByRole("menuitem", { name: "Weekly Monday" }));
  await user.click(screen.getByRole("button", { name: "Create market" }));
  await waitFor(() => expect(createProjectMarket).toHaveBeenCalledOnce());
  expect(createProjectMarket).toHaveBeenCalledWith(
    expect.objectContaining({
      devices: ["desktop", "mobile"],
      method: { kind: "copy", sourceMarketId: sourceId },
      schedule: { kind: "existing", scheduleId },
    }),
  );
}, 15_000);

it.each(["plan_limit_reached", "subscription_required"] as const)(
  "keeps the CSV drawer open and publishes %s instead of reporting success",
  async (code) => {
    publishCapacityNotice(null);
    const onAdded = vi.fn();
    const failure = { code, message: "Account capacity denied this import." };
    const action = vi.fn(async () => ({ ok: false, capacityFailure: failure }));
    const { onClose } = renderDrawer({ initialTab: "csv", addKeywordsAction: action, onAdded });
    fireEvent.change(screen.getByLabelText("Paste CSV"), {
      target: { value: "keyword,country,device\nrank tracker,US,desktop" },
    });
    fireEvent.click(screen.getByRole("button", { name: /review keywords/i }));
    await screen.findByRole("heading", { name: "Review keywords" });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    await waitFor(() => expect(capacityNoticeSnapshot()).toEqual(failure));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(onAdded).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    publishCapacityNotice(null);
  },
);
