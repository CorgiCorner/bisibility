import { mergeMessageCatalogs } from "@/i18n/catalog-contract";
import {
  renderWithProjectRunsMessages as render,
  renderWithFeatureMessages,
} from "@/i18n/test-support/render-with-feature-messages";
import { projectSchedulesPath } from "@/lib/routing/project-schedules-path";
import polishSchedules from "@/messages/core/pl/project-runs-schedules.json";
import polishShared from "@/messages/core/pl/shared.json";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScheduleEditor } from "./ScheduleEditor";
import { type ScheduleEditorProjectDefaults, scheduleEditorSchema } from "./ScheduleEditorModel";

const schedule = {
  cronExpression: null,
  enabled: true,
  frequency: "daily" as const,
  jitterMinutes: 15,
  keywordCount: 2,
  name: "Commercial daily",
  providerPolicy: null,
  publicId: "sch_story",
  serpDepth: null,
  timeOfDay: "06:00",
  timezone: null,
};

const connectedProviders = [{ label: "SerpApi", value: "serpapi" }];
const projectDefaults: ScheduleEditorProjectDefaults = {
  provider: connectedProviders[0],
  serpDepth: 20,
};

function renderEditor(
  defaults = projectDefaults,
  overrides: Partial<ComponentProps<typeof ScheduleEditor>> = {},
) {
  return render(
    <ScheduleEditor
      connectedProviders={connectedProviders}
      members={[{ name: "headless cms", publicId: "kw_saved", targetCount: 2 }]}
      projectId="prj_story"
      projectDefaults={defaults}
      projectTimezone="Europe/Madrid"
      referenceIso="2026-09-03T10:00:00.000Z"
      schedule={schedule}
      {...overrides}
    />,
  );
}

describe("ScheduleEditor", () => {
  it("uses localized weekday and month day labels without changing the saved values", async () => {
    const user = userEvent.setup();
    renderWithFeatureMessages(
      <ScheduleEditor
        connectedProviders={connectedProviders}
        isNew
        pendingMembers={[
          { name: "release notes", publicId: "kw_one", pending: true, targetCount: 1 },
        ]}
        projectId="prj_story"
        projectDefaults={projectDefaults}
        projectTimezone="Europe/Warsaw"
        schedule={{ ...schedule, name: "", publicId: "new", keywordCount: 0 }}
      />,
      { locale: "pl", messages: mergeMessageCatalogs(polishShared, polishSchedules) },
    );
    const frequency = screen.getByRole("button", { name: "Częstotliwość" });
    const name = screen.getByRole("textbox", { name: "Nazwa" });
    await user.click(frequency);
    await user.click(screen.getByRole("menuitem", { name: "Co tydzień" }));
    expect(name).toHaveValue("Co tydzień · pon. 06:00");
    expect(document.querySelector("input[name=weekday]")).toHaveValue("Monday");
    await user.click(frequency);
    await user.click(screen.getByRole("menuitem", { name: "Co miesiąc" }));
    expect(name).toHaveValue("Co miesiąc · 1. 06:00");
    expect(screen.getByRole("button", { name: "Dzień miesiąca" })).toHaveTextContent("1.");
    expect(document.querySelector("input[name=dayOfMonth]")).toHaveValue("1st");
  });

  it("keeps all cadences reachable in a prefilled draft without sending any requests", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(projectDefaults, {
      isNew: true,
      members: [],
      schedule: { ...schedule, name: "", publicId: "new", keywordCount: 0 },
      pendingMembers: [
        {
          name: "release notes",
          publicId: "kw_one",
          pending: true,
          market: "United States",
          device: "Desktop",
          targetCount: 1,
        },
      ],
    });
    expect(screen.getByText("release notes")).toBeVisible();
    expect(screen.getByText("United States × Desktop")).toBeVisible();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    const draft = screen.getByTestId("schedule-editor-draft-members");
    expect(within(draft).queryByRole("separator")).toBeNull();
    expect(screen.getByRole("button", { name: "Add keywords" })).toHaveAttribute(
      "data-size",
      "input",
    );
    expect(screen.getByText("release notes").closest('[role="row"]')).toHaveClass("h-auto!");
    expect(screen.getByRole("button", { name: "Time zone" })).toHaveTextContent("Europe/Madrid");
    const frequency = screen.getByRole("button", { name: "Frequency" });
    expect(frequency).toHaveTextContent("Daily");
    await user.click(frequency);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Daily",
      "Weekly",
      "Monthly",
      "Custom cron",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Weekly" }));
    expect(screen.getByRole("button", { name: "Day of week" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Weekly · Mon 06:00");
    await user.click(screen.getByText("Advanced settings"));
    expect(screen.getByRole("button", { name: "Depth" })).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["weekly", "monthly"])(
    "only offers calendar day selection after a time is set for %s",
    (frequency) => {
      renderEditor(projectDefaults, { schedule: { ...schedule, frequency, timeOfDay: null } });
      expect(screen.queryByRole("button", { name: "Day of week" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Day of month" })).toBeNull();
      expect(
        screen.getByText("No fixed time - checks are spread across the interval."),
      ).toBeVisible();
      fireEvent.change(screen.getByLabelText("Time, 24-hour"), { target: { value: "06:00" } });
      expect(
        screen.getByRole("button", {
          name: frequency === "weekly" ? "Day of week" : "Day of month",
        }),
      ).toBeVisible();
    },
  );
  it("keeps dirty edits when the full-page summary updates", () => {
    const props = {
      connectedProviders,
      projectId: "prj_story",
      projectDefaults,
      projectTimezone: "Europe/Madrid",
    };
    const { rerender } = render(<ScheduleEditor {...props} schedule={schedule} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "My unsaved name" } });
    rerender(<ScheduleEditor {...props} schedule={{ ...schedule, keywordCount: 3 }} />);
    expect(screen.getByLabelText("Name")).toHaveValue("My unsaved name");
    expect(screen.getByRole("button", { name: "Save schedule" })).toBeEnabled();
    expect(screen.queryByRole("switch", { name: /default suggestion/i })).toBeNull();
    expect(screen.queryByText("Default suggestion")).toBeNull();
  });
  it("disables saving a pristine schedule and enables it only after an edit", () => {
    renderEditor();
    const save = screen.getByRole("button", { name: "Save schedule" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Updated schedule" } });
    expect(save).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: schedule.name } });
    expect(save).toBeDisabled();
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("implements frequency-dependent fields: 24h time, weekday, day-of-month, cron with next-3 preview", async () => {
    const user = userEvent.setup();
    renderEditor();

    expect(screen.getByLabelText("Time, 24-hour")).not.toHaveAttribute("pattern");
    expect(screen.getByRole("button", { name: "Save schedule" }).closest("form")).toHaveAttribute(
      "novalidate",
    );
    await user.click(screen.getByRole("radio", { name: "Weekly" }));
    expect(screen.getByRole("button", { name: "Day of week" })).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "Monthly" }));
    expect(screen.getByRole("button", { name: "Day of month" })).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "Custom cron" }));
    expect(screen.getByLabelText("Cron expression")).toBeVisible();
    expect(
      screen.getByText(/Next three: Fri 06:00, Mon 06:00, Tue 06:00 Europe\/Madrid/),
    ).toBeVisible();
  }, 20_000);

  it("implements Uses project time zone", () => {
    renderEditor();

    expect(screen.getByRole("button", { name: "Time zone" })).toHaveTextContent(
      "Uses project time zone - Europe/Madrid",
    );
  });

  it("implements Start window", () => {
    renderEditor();

    expect(screen.getByRole("button", { name: "Start window" })).toHaveTextContent(
      "Up to 15 minutes",
    );
  });

  it("preserves a distributed daily schedule instead of silently assigning 06:00", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ data: { publicId: schedule.publicId } })));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <ScheduleEditor
        connectedProviders={connectedProviders}
        projectId="prj_story"
        projectDefaults={projectDefaults}
        projectTimezone="Europe/Madrid"
        schedule={{ ...schedule, timeOfDay: null }}
      />,
    );
    expect(screen.getByLabelText("Time, 24-hour")).toHaveValue("");
    expect(screen.getByText("No fixed time - checks are spread across the day.")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Distributed daily" } });
    await user.click(screen.getByRole("button", { name: "Save schedule" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      timeOfDay: null,
      cronExpression: null,
    });
  });

  it("derives project depth and provider labels from passed defaults", () => {
    renderEditor();

    expect(screen.getByRole("button", { name: "Depth" })).toHaveTextContent(
      `Project default (Top ${projectDefaults.serpDepth})`,
    );
    expect(screen.getByRole("button", { name: "Provider" })).toHaveTextContent(
      "Project default (SerpApi)",
    );
  });

  it("updates the inherited depth label when the project default changes", () => {
    renderEditor({ ...projectDefaults, serpDepth: 50 });

    expect(screen.getByRole("button", { name: "Depth" })).toHaveTextContent(
      "Project default (Top 50)",
    );
  });

  it("offers no default schedule control", () => {
    renderEditor();
    expect(screen.queryByRole("switch", { name: /default suggestion/i })).toBeNull();
    expect(screen.queryByText("Default suggestion")).toBeNull();
  });

  it("uses the Zod 30-minute validation message instead of native form validation", async () => {
    const user = userEvent.setup();
    renderEditor();

    await user.clear(screen.getByLabelText("Time, 24-hour"));
    await user.type(screen.getByLabelText("Time, 24-hour"), "06:15");
    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    expect(await screen.findByText("Enter a time ending in :00 or :30.")).toBeVisible();
    expect(screen.getByLabelText("Time, 24-hour")).toHaveAccessibleErrorMessage(
      "Enter a time ending in :00 or :30.",
    );
  });

  it("renders localized maximum-length validation for editable schedule fields", async () => {
    const user = userEvent.setup();
    renderEditor();

    await user.clear(screen.getByLabelText("Name"));
    await user.paste("x".repeat(81));
    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    expect(await screen.findByText("Schedule names are 80 characters or fewer.")).toBeVisible();
  });

  it("implements members with pending Moves from", async () => {
    const user = userEvent.setup();
    render(
      <ScheduleEditor
        candidates={[
          {
            device: "Desktop",
            market: "Spain",
            name: "api first cms",
            publicId: "kw_move",
            scheduleId: "sch_other",
            sourceName: "Daily 06:00",
            tags: ["commercial"],
            targetCount: 2,
          },
          {
            device: "Mobile",
            market: "Spain",
            name: "static site generator",
            publicId: "kw_manual",
            scheduleId: null,
            tags: [],
            targetCount: 2,
          },
        ]}
        connectedProviders={connectedProviders}
        projectId="prj_story"
        projectDefaults={projectDefaults}
        projectTimezone="Europe/Madrid"
        schedule={schedule}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add keywords" }));
    expect(screen.getByRole("heading", { name: /Add keywords/ })).toBeVisible();
    expect(screen.getByText("to Commercial daily")).toBeVisible();
  }, 20_000);

  it("stages new schedule keywords in the drawer before assigning them after create", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { publicId: "sch_created" } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { updated: 1 } })));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ScheduleEditor
        connectedProviders={connectedProviders}
        candidates={[
          {
            device: "Desktop",
            market: "Spain",
            name: "api first cms",
            publicId: "kw_move",
            scheduleId: "sch_other",
            sourceName: "Daily 06:00",
            tags: ["commercial"],
            targetCount: 2,
          },
        ]}
        isNew
        projectId="prj_story"
        projectDefaults={projectDefaults}
        projectTimezone="Europe/Madrid"
        schedule={{ ...schedule, keywordCount: 0, publicId: "new" }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add keywords" }));
    await user.click(screen.getByRole("checkbox", { name: /api first cms/ }));
    await user.click(screen.getByRole("button", { name: "Add 1 keyword" }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("Moves from Daily 06:00")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/check-schedules",
      "/api/check-schedules/sch_created/keywords",
    ]);
    expect(routerMock.replace).toHaveBeenCalledWith(
      `${projectSchedulesPath("prj_story", "sch_created")}?saved=1`,
    );
  });

  it("preserves the creation acknowledgment after navigation and does not promise plans for a paused schedule", () => {
    render(
      <ScheduleEditor
        connectedProviders={connectedProviders}
        initialSaveConfirmed
        planningMinutes={15}
        projectId="prj_story"
        projectDefaults={projectDefaults}
        projectTimezone="UTC"
        schedule={{ ...schedule, enabled: false }}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Schedule saved.");
    expect(screen.queryByText(/Planned runs usually appear/)).toBeNull();
  });

  it("creates the first schedule without selecting a default", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { publicId: "sch_created" } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { publicId: "sch_created" } })));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ScheduleEditor
        connectedProviders={connectedProviders}
        isNew
        projectId="prj_story"
        projectDefaults={projectDefaults}
        projectTimezone="Europe/Madrid"
        schedule={{ ...schedule, keywordCount: 0, publicId: "new" }}
      />,
    );

    expect(screen.getByText("0 keywords")).toBeVisible();
    expect(screen.getByText(/No keywords assigned.*will not plan new checks/)).toBeVisible();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByText("Default suggestion")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/check-schedules"]);
  });

  it("implements consequence line counts every move", () => {
    render(
      <ScheduleEditor
        pendingMembers={[
          {
            name: "api first cms",
            pending: true,
            publicId: "kw_move",
            sourceName: "Daily 06:00",
            targetCount: 2,
          },
          { name: "static site generator", pending: true, publicId: "kw_manual", targetCount: 2 },
        ]}
        connectedProviders={connectedProviders}
        projectId="prj_story"
        projectDefaults={projectDefaults}
        projectTimezone="Europe/Madrid"
        schedule={schedule}
      />,
    );

    expect(
      screen.getByText(
        "Saving moves 1 keyword from other schedules and 1 keyword from manual into Commercial daily.",
      ),
    ).toBeVisible();
  });

  it("uses a strict RHF and Zod schema", () => {
    expect(
      scheduleEditorSchema.safeParse({
        cronExpression: "0 6 * * *",
        dayOfMonth: "1st",
        extra: true,
        frequency: "daily",
        jitterMinutes: "15",
        name: "Daily 06:00",
        providerPolicy: "project",
        serpDepth: "project",
        timeOfDay: "06:00",
        timezone: "",
        weekday: "Monday",
      }).success,
    ).toBe(false);
  });

  it("validates depth through the shared depth schema", () => {
    expect(
      scheduleEditorSchema.safeParse({
        cronExpression: "0 6 * * *",
        dayOfMonth: "1st",
        frequency: "daily",
        jitterMinutes: "15",
        name: "Daily 06:00",
        providerPolicy: "project",
        serpDepth: "30",
        timeOfDay: "06:00",
        timezone: "",
        weekday: "Monday",
      }).success,
    ).toBe(false);
  });

  it("keeps the editor as preview-only when the viewer cannot save", () => {
    renderEditor(projectDefaults, { canEdit: false });

    expect(screen.getByText("Preview only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save schedule" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add keywords" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Add keywords" })).not.toBeInTheDocument();
  });
});
