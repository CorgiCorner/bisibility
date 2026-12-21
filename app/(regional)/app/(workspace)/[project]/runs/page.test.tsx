import { ProjectRunsCursorError } from "@/lib/runs/cursor";
import { redirect, unstable_rethrow } from "@/tests/next-navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RunsPage from "./page";

const mocks = vi.hoisted(() => ({
  content: vi.fn(() => null),
  loadError: vi.fn(() => null),
  hasEnabledKeywordSchedule: vi.fn(),
  listProjectRuns: vi.fn(),
  readOperationSnapshot: vi.fn(),
  requireReadableProject: vi.fn(),
  resolveProjectAccess: vi.fn(),
}));

vi.mock("@/components/project-runs/ProjectRunsContent", () => ({
  ProjectRunsContent: mocks.content,
  ProjectRunsLoadError: mocks.loadError,
}));
vi.mock("@/lib/queries/_auth", () => ({
  requireReadableProject: mocks.requireReadableProject,
  resolveProjectAccess: mocks.resolveProjectAccess,
}));
vi.mock("@/lib/queries/check-schedule-planning", () => ({
  hasEnabledKeywordSchedule: mocks.hasEnabledKeywordSchedule,
}));
vi.mock("@/lib/schedules/planning-visibility", () => ({ schedulePlanningMinutes: () => 15 }));
vi.mock("@/lib/rank-check/runs/snapshot", () => ({
  readOperationSnapshot: mocks.readOperationSnapshot,
}));
vi.mock("@/lib/runs/project-runs-query", () => ({ listProjectRuns: mocks.listProjectRuns }));

const projectRef = "prj_abcdefghijklmnopqrstuvwx";

describe("RunsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveProjectAccess.mockResolvedValue({ projectId: "project_1", publicId: projectRef });
    mocks.requireReadableProject.mockResolvedValue({
      actor: {
        id: "user_1",
        memberships: [{ projectId: "project_1", role: "member" }],
        role: "member",
      },
      project: { id: "project_1", name: "Example", publicId: projectRef, writeMode: "active" },
    });
    mocks.hasEnabledKeywordSchedule.mockResolvedValue(true);
    mocks.listProjectRuns.mockResolvedValue({
      counts: { rankChecks: 0, searchConsole: 1, total: 1 },
      nextCursor: null,
      runs: [],
    });
    mocks.readOperationSnapshot.mockResolvedValue([
      {
        capabilities: { pause: true, resume: false, retry: false },
        id: "import_1",
        kind: "gsc_import",
        presentation: { action: "pause", supportingText: null, title: "Importing" },
        progress: { done: 28, total: 488 },
        property: "sc-domain:example.com",
        state: "running",
      },
    ]);
  });

  it("loads the default page and passes one active GSC snapshot alongside the durable list", async () => {
    const rendered = await RunsPage({
      params: Promise.resolve({ project: projectRef }),
      searchParams: Promise.resolve({}),
    });
    const content = (
      rendered.props.children as { props: { children: { props: Record<string, unknown> } } }
    ).props.children.props;

    expect(mocks.listProjectRuns).toHaveBeenCalledWith(
      { id: "project_1", name: "Example", publicId: projectRef },
      { cursor: null, limit: 20, source: "all", status: "all", view: "timeline" },
    );
    expect(mocks.readOperationSnapshot).toHaveBeenCalledTimes(1);
    expect(mocks.readOperationSnapshot).toHaveBeenCalledWith("project_1");
    expect(mocks.hasEnabledKeywordSchedule).toHaveBeenCalledWith("project_1");
    expect(content).toMatchObject({
      hasEnabledKeywordSchedule: true,
      operations: [expect.objectContaining({ id: "import_1", progress: { done: 28, total: 488 } })],
      projectRef,
      schedulePlanningMinutes: 15,
    });
  });

  it("opens old Planned URLs with the Upcoming query and preserves pagination", async () => {
    await RunsPage({
      params: Promise.resolve({ project: projectRef }),
      searchParams: Promise.resolve({
        view: "planned",
        cursor: "upcoming-page",
        source: "rank_checks",
      }),
    });
    expect(mocks.listProjectRuns).toHaveBeenCalledWith(expect.anything(), {
      cursor: "upcoming-page",
      limit: 20,
      source: "rank_checks",
      status: "all",
      view: "planned",
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("removes the hidden status restriction from legacy Planned links", async () => {
    redirect.mockImplementationOnce(() => {
      throw new Error("NEXT_REDIRECT");
    });
    await expect(
      RunsPage({
        params: Promise.resolve({ project: projectRef }),
        searchParams: Promise.resolve({
          view: "planned",
          status: "attention",
          cursor: "old-page",
          source: "rank_checks",
        }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith(
      `/app/${projectRef}/runs?view=planned&source=rank_checks`,
    );
    expect(mocks.listProjectRuns).not.toHaveBeenCalled();
  });

  it("passes the GSC-only URL filter to the durable list without changing the page limit", async () => {
    await RunsPage({
      params: Promise.resolve({ project: projectRef }),
      searchParams: Promise.resolve({ source: "search_console" }),
    });

    expect(mocks.listProjectRuns).toHaveBeenCalledWith(
      { id: "project_1", name: "Example", publicId: projectRef },
      { cursor: null, limit: 20, source: "search_console", status: "all", view: "timeline" },
    );
  });

  it("logs stage, codes, and redacted message when listProjectRuns fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const redactedSourceUrl = ["postgres", "admin:supersecret@db.internal:5432/app"].join("://");
      const failure = Object.assign(
        new Error(`${redactedSourceUrl} failed: invalid input syntax for type bigint: "1.5"`),
        { code: "P2010", meta: { code: "22P02" } },
      );
      mocks.listProjectRuns.mockRejectedValueOnce(failure);

      const rendered = await RunsPage({
        params: Promise.resolve({ project: projectRef }),
        searchParams: Promise.resolve({}),
      });
      const fallback = (
        rendered.props.children as { props: { children: { props: Record<string, unknown> } } }
      ).props.children.props;

      expect(fallback).toMatchObject({ projectRef, stale: false });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const [label, payload] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
      expect(label).toBe("[project-runs] Failed to load project runs");
      expect(payload).toMatchObject({
        databaseCode: "22P02",
        errorCode: "P2010",
        errorName: "Error",
        hasCursor: false,
        projectRef,
        source: "all",
        stage: "listProjectRuns",
        status: "all",
        view: "timeline",
      });
      expect(String(payload.message)).toContain("[REDACTED]");
      expect(String(payload.message)).not.toContain("supersecret");
      expect(String(payload.stack ?? "")).not.toContain("supersecret");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("records the failing stage when readOperationSnapshot rejects", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      mocks.readOperationSnapshot.mockRejectedValueOnce(new Error("snapshot boom"));

      const rendered = await RunsPage({
        params: Promise.resolve({ project: projectRef }),
        searchParams: Promise.resolve({}),
      });
      const fallback = (
        rendered.props.children as { props: { children: { props: Record<string, unknown> } } }
      ).props.children.props;

      expect(fallback).toMatchObject({ projectRef, stale: false });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0]?.[1]).toMatchObject({ stage: "readOperationSnapshot" });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("does not log expected stale cursor errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      mocks.listProjectRuns.mockRejectedValueOnce(new ProjectRunsCursorError("stale cursor"));

      const rendered = await RunsPage({
        params: Promise.resolve({ project: projectRef }),
        searchParams: Promise.resolve({ cursor: "old-cursor" }),
      });
      const fallback = (
        rendered.props.children as { props: { children: { props: Record<string, unknown> } } }
      ).props.children.props;

      expect(fallback).toMatchObject({ projectRef, stale: true });
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("rethrows Next.js control-flow errors without logging", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const controlFlow = new Error("NEXT_REDIRECT");
      mocks.listProjectRuns.mockRejectedValueOnce(controlFlow);
      unstable_rethrow.mockImplementation((err) => {
        if (err === controlFlow) {
          throw err;
        }
      });

      await expect(
        RunsPage({
          params: Promise.resolve({ project: projectRef }),
          searchParams: Promise.resolve({}),
        }),
      ).rejects.toBe(controlFlow);
      expect(unstable_rethrow).toHaveBeenCalledWith(controlFlow);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      unstable_rethrow.mockImplementation(() => undefined);
      errorSpy.mockRestore();
    }
  });
});
