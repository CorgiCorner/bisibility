import { renderWithProjectRunsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { ApiNotFoundError } from "@/lib/api/errors";
import { notFound } from "@/tests/next-navigation";
import { screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SchedulePage from "./page";

const mocks = vi.hoisted(() => ({
  getDefaults: vi.fn(),
  history: vi.fn(),
  getSerpProviderChain: vi.fn(),
  listCandidates: vi.fn(),
  getSchedule: vi.fn(),
  listSchedules: vi.fn(),
  requireReadableProject: vi.fn(),
  resolveProjectAccess: vi.fn(),
}));

vi.mock("@/lib/queries/_auth", () => mocks);
vi.mock("@/lib/auth/authorize", () => ({ getProjectRole: () => "admin" }));
vi.mock("@/lib/queries/schedule-run-history", () => ({ scheduleRunHistory: mocks.history }));
vi.mock("@/lib/queries/rank-check-runs", () => ({
  getCheckSchedule: mocks.getSchedule,
  listCheckSchedules: mocks.listSchedules,
}));
vi.mock("@/lib/queries/check-schedule-list", () => ({
  listCheckScheduleRows: mocks.listSchedules,
}));
vi.mock("@/lib/queries/check-schedule-members", () => ({
  listScheduleMemberCandidates: mocks.listCandidates,
}));
vi.mock("@/lib/queries/workspace-request-data", () => ({
  getRequestProjectDefaults: mocks.getDefaults,
  getRequestSerpProviderChain: mocks.getSerpProviderChain,
}));
vi.mock("@/components/project-runs/ProjectRunsFeatureBoundary", async () => {
  const { projectRunsFeatureTestMessages } = await import(
    "@/i18n/test-support/feature-test-messages"
  );
  return {
    loadProjectRunsMessages: async () => ({
      locale: "en" as const,
      messages: projectRunsFeatureTestMessages,
      timeZone: "UTC",
    }),
    ProjectRunsFeatureBoundary: ({ children }: { children: ReactNode }) => children,
  };
});

describe("SchedulePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveProjectAccess.mockResolvedValue({ projectId: "project_1", publicId: "prj_1" });
    mocks.requireReadableProject.mockResolvedValue({ project: { id: "project_1" } });
    mocks.getDefaults.mockResolvedValue({ serpDepth: 20, timezone: "Europe/Madrid" });
    mocks.getSerpProviderChain.mockResolvedValue([{ provider: "serpapi" }]);
    mocks.listSchedules.mockResolvedValue([{ isDefault: true, name: "Daily 06:00" }]);
    mocks.listCandidates.mockResolvedValue([]);
    mocks.getSchedule.mockResolvedValue({
      cronExpression: null,
      enabled: true,
      frequency: "daily",
      isDefault: true,
      jitterMinutes: 15,
      keywordCount: 0,
      name: "Daily 06:00",
      providerPolicy: null,
      publicId: "sch_1",
      serpDepth: null,
      timeOfDay: "06:00",
      timezone: null,
    });
  });

  it("renders archived details and history without editable fields", async () => {
    const current = await mocks.getSchedule();
    mocks.getSchedule.mockResolvedValue({
      ...current,
      archivedAt: "2026-09-08T17:00:00.000Z",
      enabled: false,
      isDefault: false,
    });
    mocks.history.mockResolvedValue({ data: [], nextCursor: null });
    render(
      await SchedulePage({ params: Promise.resolve({ project: "prj_1", publicId: "sch_1" }) }),
    );
    expect(screen.getByRole("region", { name: "Archived schedule" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Run history" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save schedule" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Archived schedules" })).toHaveAttribute(
      "href",
      "/app/prj_1/schedules?status=archived",
    );
    expect(mocks.history).toHaveBeenCalledWith("project_1", "sch_1", undefined);
  });

  it("renders the authorized schedule editor from the merged schedule read API", async () => {
    render(
      await SchedulePage({
        params: Promise.resolve({ project: "prj_1", publicId: "sch_1" }),
      }),
    );

    expect(screen.getByRole("heading", { name: "Daily 06:00" })).toBeVisible();
    expect(screen.getByRole("link", { name: "All schedules" })).toHaveAttribute(
      "href",
      "/app/prj_1/schedules",
    );
    expect(screen.getByText("Daily, 06:00")).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy schedule ID" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Schedule editor" })).toHaveTextContent(
      "Save schedule",
    );
    expect(mocks.getSchedule).toHaveBeenCalledWith("project_1", "sch_1");
    expect(screen.queryByText("Default suggestion")).toBeNull();
  });

  it("shows Manual with a compact, copyable schedule ID", async () => {
    const publicId = "sch_y9iq0n8zdadx9f7qwdg07464";
    const schedule = await mocks.getSchedule();
    mocks.getSchedule.mockResolvedValue({
      ...schedule,
      frequency: "manual",
      name: "Manual",
      publicId,
      timeOfDay: null,
    });
    render(await SchedulePage({ params: Promise.resolve({ project: "prj_1", publicId }) }));

    expect(screen.getByText("sch_y9iq0n…g07464").parentElement).toHaveAttribute("title", publicId);
    expect(screen.queryByText(publicId)).not.toBeInTheDocument();
    expect(screen.queryByText(/manual, custom cron/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy schedule ID" })).toBeVisible();
  });

  it("renders the unsaved schedule subtitle and data-derived primary defaults", async () => {
    mocks.listSchedules.mockResolvedValue([]);

    render(
      await SchedulePage({
        params: Promise.resolve({ project: "prj_1", publicId: "new" }),
      }),
    );

    expect(
      screen.getByText(
        "Not saved yet. It runs on its cadence once saved with at least one keyword.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Depth" })).toHaveTextContent(
      `Project default (Top ${20})`,
    );
    expect(screen.getByRole("button", { name: "Provider" })).toHaveTextContent(
      "Project default (SerpApi)",
    );
    expect(screen.getByRole("heading", { name: "New schedule" })).toBeVisible();
    expect(mocks.getSchedule).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Copy schedule ID" })).not.toBeInTheDocument();
  });

  const manual = {
    device: "Desktop",
    market: "Poland",
    name: "release notes",
    publicId: "kw_one",
    scheduleId: null,
    sourceName: null,
    tags: [],
    targetCount: 1,
    manual: true,
  };
  it.each([["kw_one"], [["kw_one", "kw_one"]]])(
    "preselects manual keywords once in a new draft (%j)",
    async (keyword) => {
      mocks.listCandidates.mockResolvedValue([
        manual,
        { ...manual, publicId: "kw_two", name: "not selected" },
      ]);
      render(
        await SchedulePage({
          params: Promise.resolve({ project: "prj_1", publicId: "new" }),
          searchParams: Promise.resolve({ keyword }),
        }),
      );
      expect(screen.getAllByText("release notes")).toHaveLength(1);
      expect(screen.queryByText("not selected")).toBeNull();
      expect(screen.getByRole("button", { name: "Actions for release notes" })).toBeVisible();
      expect(screen.getByRole("button", { name: "Save schedule" })).toBeVisible();
      expect(mocks.getSchedule).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["new", ["kw_one", "kw_other_project"]],
    ["new", ["kw_one", "kw_assigned"]],
    ["new", ["kw_one", "kw_nonmanual"]],
    ["sch_1", ["kw_one"]],
  ] as const)("ignores incomplete or inapplicable selections on %s (%j)", async (publicId, ids) => {
    mocks.listCandidates.mockResolvedValue([
      manual,
      { ...manual, publicId: "kw_assigned", scheduleId: "sch_2", name: "assigned" },
      { ...manual, publicId: "kw_nonmanual", manual: false, name: "not manual" },
    ]);
    render(
      await SchedulePage({
        params: Promise.resolve({ project: "prj_1", publicId }),
        searchParams: Promise.resolve({ keyword: [...ids] }),
      }),
    );
    expect(screen.queryByText("release notes")).toBeNull();
    expect(screen.queryByText("assigned")).toBeNull();
    expect(screen.queryByText("not manual")).toBeNull();
  });

  it("returns not found instead of rendering the new schedule for an unknown id", async () => {
    mocks.getSchedule.mockResolvedValue(null);
    vi.mocked(notFound).mockImplementation(() => {
      throw new Error("NEXT_NOT_FOUND");
    });

    await expect(
      SchedulePage({
        params: Promise.resolve({ project: "prj_1", publicId: "sch_deleted" }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getSchedule).toHaveBeenCalledWith("project_1", "sch_deleted");
  });

  it("uses the request reference time for a custom cron preview", async () => {
    mocks.getSchedule.mockResolvedValue({
      cronExpression: "0 6 * * 1-5",
      enabled: true,
      frequency: "custom_cron",
      isDefault: true,
      jitterMinutes: 15,
      keywordCount: 0,
      name: "Weekday cron",
      providerPolicy: null,
      publicId: "sch_1",
      serpDepth: null,
      timeOfDay: null,
      timezone: null,
    });

    render(
      await SchedulePage({
        params: Promise.resolve({ project: "prj_1", publicId: "sch_1" }),
        referenceIso: "2026-09-03T10:00:00.000Z",
      }),
    );

    expect(
      screen.getByText(/Next three: Fri 06:00, Mon 06:00, Tue 06:00 Europe\/Madrid/),
    ).toBeVisible();
  });

  it("rejects an unauthorized actor before rendering the route", async () => {
    mocks.requireReadableProject.mockRejectedValue(new Error("Unauthorized"));

    await expect(
      SchedulePage({
        params: Promise.resolve({ project: "prj_1", publicId: "sch_1" }),
      }),
    ).rejects.toThrow("Unauthorized");
    expect(mocks.requireReadableProject).toHaveBeenCalledWith("prj_1");
  });

  it("renders not found for a foreign or unknown schedule", async () => {
    mocks.getSchedule.mockRejectedValueOnce(new ApiNotFoundError("Check schedule not found."));
    const missing = new Error("NEXT_NOT_FOUND");
    vi.mocked(notFound).mockImplementationOnce(() => {
      throw missing;
    });

    await expect(
      SchedulePage({ params: Promise.resolve({ project: "prj_1", publicId: "sch_missing" }) }),
    ).rejects.toBe(missing);
    expect(notFound).toHaveBeenCalledOnce();
  });
});
