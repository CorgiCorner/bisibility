import type { ApiScope, ProjectKeyAuth } from "@/lib/api/auth";
import { dataSyncPublicId } from "@/lib/api/schedule-public-id";
import { scheduleResource } from "@/lib/api/schedule-resource";
import { ScheduleReviewRequiredError, ScheduleReviewStaleError } from "@/lib/schedules/errors";
import { dataSyncFixture, localScheduleFixture } from "@/lib/schedules/read-only.test-fixture";
import { beforeEach, expect, it, vi } from "vitest";
import { getMcpToolDefinitions } from "./definitions";
import { restFailureToolError } from "./result";
import { dispatchScheduleTool } from "./schedule-tools";
import { dispatchMcpTool } from "./tools";

const projectId = "prj_a00000000000000000000000";
const other = "prj_b00000000000000000000000";
const rankId = "sch_a00000000000000000000000";
const keywordId = "kw_a00000000000000000000000";
const localId = "lmn_a00000000000000000000000";
const syncId = dataSyncPublicId(projectId, "sitemap");
const syncRow = { ...dataSyncFixture("sitemap"), id: `sync:${projectId}:sitemap` };
const syncKinds = ["domain_rating", "sitemap", "search_console", "page_indexing"] as const;
const syncRows = Object.fromEntries(
  syncKinds.map((kind) => [
    `sync:${projectId}:${kind}`,
    { ...dataSyncFixture(kind), id: `sync:${projectId}:${kind}` },
  ]),
);
const ratingId = dataSyncPublicId(projectId, "domain_rating");

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  state: vi.fn(),
  preview: vi.fn(),
  manual: vi.fn(),
  keywordCount: vi.fn(),
  membership: vi.fn(),
  localMonitor: vi.fn(),
  project: vi.fn(),
}));
vi.mock("@/lib/schedules/service", () => ({ getSchedule: mocks.get, listSchedules: mocks.list }));
vi.mock("@/lib/schedules/mutations", () => ({
  createSchedule: mocks.create,
  updateSchedule: mocks.update,
  setScheduleState: mocks.state,
}));
vi.mock("@/lib/schedules/preview", () => ({ previewScheduleChange: mocks.preview }));
vi.mock("@/lib/schedules/keyword-membership", () => ({ setKeywordScheduleManual: mocks.manual }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    keyword: { count: mocks.keywordCount },
    localMonitor: { findFirst: mocks.localMonitor },
    membership: { findFirst: mocks.membership },
    project: { findUnique: mocks.project },
  },
}));

function auth(scopes: ApiScope[] = ["write"], writeMode = "active"): ProjectKeyAuth {
  return {
    kind: "project_key",
    creatorRole: "owner",
    apiKey: {
      id: "key",
      name: "key",
      prefix: "key",
      projectId: "project",
      createdById: "creator",
      scopes,
    },
    project: {
      id: "project",
      publicId: projectId,
      name: "Project",
      ownerId: "owner",
      domain: "example.com",
      createdAt: new Date(0),
      updatedAt: new Date(0),
      writeMode,
    },
  };
}

const createArgs = { kind: "rank", name: "Daily", cadence: { frequency: "daily" } };
const updateArgs = { schedule_id: rankId, cadence: { frequency: "weekly", time_of_day: null } };
const membershipArgs = { keyword_ids: [keywordId], schedule_id: rankId };
const previewArgs = { operation: "update_schedule", arguments: updateArgs };

const scheduleCases = [
  ["list_schedules", {}, "read"],
  ["get_schedule", { schedule_id: rankId }, "read"],
  ["preview_schedule_change", previewArgs, "write"],
  ["create_schedule", createArgs, "write"],
  ["update_schedule", updateArgs, "write"],
  ["set_keyword_schedule", membershipArgs, "write"],
  ["add_keywords", { keywords: ["new keyword"], schedule_id: rankId }, "write"],
] as const;

const review = {
  preview_token: "signed-token",
  expected_revision: "1",
  window_start: "2026-11-17T20:00:00.000Z",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.list.mockResolvedValue([syncRow]);
  mocks.get.mockImplementation(
    async (_project: string, id: string) =>
      ({
        [rankId]: {
          id: rankId,
          kind: "rank",
          cadence: {},
          rank: { jitterMinutes: 0 },
          state: "active",
        },
        [localId]: { ...localScheduleFixture, id: localId },
        ...syncRows,
      })[id] ?? null,
  );
  mocks.create.mockResolvedValue({ publicId: rankId });
  mocks.update.mockResolvedValue({ updated: 1 });
  mocks.state.mockResolvedValue({ changed: true });
  mocks.manual.mockResolvedValue({ updated: 1 });
  mocks.preview.mockResolvedValue({ ...review, requires_review: true });
  mocks.keywordCount.mockResolvedValue(1);
});

it.each(scheduleCases)(
  "%s refuses a different project before calling services",
  async (name, args) => {
    expect(await dispatchMcpTool(name, { ...args, project_id: other }, auth())).toMatchObject({
      ok: false,
      status: 404,
    });
    for (const mock of [
      mocks.get,
      mocks.list,
      mocks.create,
      mocks.update,
      mocks.preview,
      mocks.state,
      mocks.keywordCount,
    ])
      expect(mock).not.toHaveBeenCalled();
  },
);

it.each(scheduleCases)("%s requires its project scope (%s, %s)", async (name, args, scope) => {
  const scopes: ApiScope[] = scope === "read" ? [] : ["read"];
  expect(
    await dispatchMcpTool(name, { ...args, project_id: projectId }, auth(scopes)),
  ).toMatchObject({
    ok: false,
    status: 403,
  });
  for (const mock of [
    mocks.get,
    mocks.list,
    mocks.create,
    mocks.update,
    mocks.preview,
    mocks.state,
    mocks.keywordCount,
  ])
    expect(mock).not.toHaveBeenCalled();
});

it("intersects a personal token's scope with live project membership facts", async () => {
  const personal = {
    kind: "personal_token",
    user: { id: "user", email: "user@example.com", name: "Viewer", publicId: null },
    token: {
      id: "pat",
      name: "token",
      prefix: "token",
      publicId: null,
      scopes: ["write"],
      userId: "user",
    },
    memberships: [{ projectId: "project", role: "viewer" }],
  } as const;
  mocks.project.mockResolvedValue(auth().project);
  const args = { project_id: projectId };
  expect((await dispatchMcpTool("list_schedules", args, personal)).ok).toBe(true);
  expect(
    (await dispatchMcpTool("create_schedule", { ...args, ...createArgs }, personal)).status,
  ).toBe(403);
  expect(
    (await dispatchMcpTool("list_schedules", args, { ...personal, memberships: [] })).status,
  ).toBe(404);
});

it("reads a held project using the public REST projection and refuses writes to it", async () => {
  const args = { project_id: projectId };
  expect(
    await dispatchMcpTool(
      "list_schedules",
      { ...args, kind: "sitemap_fetch", limit: 1 },
      auth(["read"], "migration_hold"),
    ),
  ).toMatchObject({
    ok: true,
    payload: { data: [scheduleResource(syncRow)], meta: { next_cursor: null } },
  });
  expect(
    await dispatchMcpTool("get_schedule", { ...args, schedule_id: syncId }, auth(["read"])),
  ).toMatchObject({
    ok: true,
    payload: scheduleResource(syncRow),
  });
  expect(mocks.get).toHaveBeenCalledWith("project", syncRow.id);
  expect(
    await dispatchMcpTool(
      "create_schedule",
      { ...args, ...createArgs },
      auth(["write"], "migration_hold"),
    ),
  ).toMatchObject({
    ok: false,
    status: 423,
  });
});

it("refuses foreign and malformed schedule IDs", async () => {
  const get = (schedule_id: string) =>
    dispatchMcpTool("get_schedule", { project_id: projectId, schedule_id }, auth(["read"]));
  expect((await get(dataSyncPublicId(other, "sitemap"))).status).toBe(404);
  expect((await get(syncRow.id)).status).toBe(400);
  expect(mocks.get).not.toHaveBeenCalled();
  expect((await get("sch_b00000000000000000000000")).status).toBe(404);
  expect(mocks.get).toHaveBeenCalledWith("project", "sch_b00000000000000000000000");
});

it("refuses foreign keywords before changing schedule membership", async () => {
  mocks.keywordCount.mockResolvedValue(0);
  expect(
    (
      await dispatchMcpTool(
        "set_keyword_schedule",
        { ...membershipArgs, project_id: projectId },
        auth(),
      )
    ).status,
  ).toBe(404);
  expect(mocks.keywordCount).toHaveBeenCalledWith({
    where: { archivedAt: null, projectId: "project", publicId: { in: [keywordId] } },
  });
  expect(mocks.update).not.toHaveBeenCalled();
});

it("validates filters before reading and previews the exact canonical write", async () => {
  expect(
    (await dispatchMcpTool("list_schedules", { project_id: projectId, kind: "bogus" }, auth()))
      .status,
  ).toBe(400);
  expect(mocks.list).not.toHaveBeenCalled();
  expect(
    await dispatchMcpTool(
      "preview_schedule_change",
      { ...previewArgs, project_id: projectId },
      auth(),
    ),
  ).toMatchObject({
    ok: true,
    payload: review,
  });
  expect(mocks.preview).toHaveBeenCalledWith(
    "project",
    { projectKeyId: "key" },
    expect.objectContaining({
      op: "update",
      id: rankId,
      body: { kind: "rank", input: expect.objectContaining({ frequency: "weekly" }) },
    }),
  );
  expect(mocks.update).not.toHaveBeenCalled();
});

it("rejects data-sync creation", async () => {
  const args = { project_id: projectId };
  const created = await dispatchMcpTool(
    "create_schedule",
    { ...args, ...createArgs, kind: "sitemap_fetch" },
    auth(),
  );
  expect(created).toMatchObject({
    ok: false,
    status: 400,
    payload: { code: "schedule_create_unsupported" },
  });
  expect(mocks.create).not.toHaveBeenCalled();
});

it("rejects data-sync settings edits and permits state-only updates", async () => {
  const args = { project_id: projectId };
  expect(
    (
      await dispatchMcpTool(
        "update_schedule",
        { ...args, schedule_id: syncId, state: "paused", name: "Other" },
        auth(["admin"]),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await dispatchMcpTool(
        "update_schedule",
        { ...args, schedule_id: syncId, state: "archived" },
        auth(["admin"]),
      )
    ).status,
  ).toBe(400);
  expect(mocks.state).not.toHaveBeenCalled();
  expect(
    (
      await dispatchMcpTool(
        "update_schedule",
        { ...args, schedule_id: syncId, state: "paused" },
        auth(["admin"]),
      )
    ).ok,
  ).toBe(true);
  expect(mocks.state).toHaveBeenCalledWith(
    "project",
    expect.anything(),
    syncRow.id,
    "paused",
    {
      kind: "data_sync",
      projectPublicId: projectId,
      syncKind: "sitemap",
      publicWrite: true,
      auditActorId: null,
    },
    { atomic: true, gate: true, review: undefined, reviewPrincipal: { projectKeyId: "key" } },
  );
});

it("uses the current monitor version unless the local state change supplies one", async () => {
  const args = { project_id: projectId, schedule_id: localId, state: "paused" };
  const local = (version: number) =>
    expect.objectContaining({
      kind: "local_monitor",
      local: expect.objectContaining({ expectedVersion: version, monitorId: localId }),
    });
  mocks.localMonitor.mockResolvedValue({ version: 11 });
  expect((await dispatchMcpTool("update_schedule", args, auth())).ok).toBe(true);
  expect(mocks.localMonitor).toHaveBeenCalledWith({
    where: { projectId: "project", publicId: localId },
    select: { version: true },
  });
  expect(mocks.state).toHaveBeenLastCalledWith(
    "project",
    expect.anything(),
    localId,
    "paused",
    local(11),
    expect.anything(),
  );
  expect(
    (await dispatchMcpTool("update_schedule", { ...args, expected_version: 7 }, auth())).ok,
  ).toBe(true);
  expect(mocks.localMonitor).toHaveBeenCalledOnce();
  expect(mocks.state).toHaveBeenLastCalledWith(
    "project",
    expect.anything(),
    localId,
    "paused",
    local(7),
    expect.anything(),
  );
  mocks.localMonitor.mockResolvedValue(null);
  expect(await dispatchMcpTool("update_schedule", args, auth())).toMatchObject({ status: 404 });
  expect(
    (await dispatchMcpTool("update_schedule", { ...args, state: "active" }, auth())).status,
  ).toBe(400);
});

it.each([
  [new ScheduleReviewRequiredError(), 428],
  [new ScheduleReviewStaleError("preview_mismatch"), 409],
] as const)("surfaces %s as an actionable tool error", async (error, status) => {
  mocks.update.mockRejectedValue(error);
  const failed = await dispatchMcpTool(
    "update_schedule",
    { ...updateArgs, project_id: projectId, review },
    auth(),
  );
  expect(failed).toMatchObject({ ok: false, status });
  expect(restFailureToolError(failed.payload, failed.status, true)).toMatchObject({
    code: error.code,
    message: expect.stringMatching(/preview_schedule_change.*review\.preview_token/),
  });
});

it("submits an echoed review, and calls the manual mutation without a token", async () => {
  const args = { project_id: projectId };
  expect(
    (await dispatchMcpTool("set_keyword_schedule", { ...args, ...membershipArgs, review }, auth()))
      .ok,
  ).toBe(true);
  expect(mocks.update).toHaveBeenCalledWith(
    "project",
    expect.anything(),
    rankId,
    expect.objectContaining({ kind: "rank-membership" }),
    { atomic: true, gate: true, review, reviewPrincipal: { projectKeyId: "key" } },
  );
  expect(
    (
      await dispatchMcpTool(
        "set_keyword_schedule",
        { ...args, ...membershipArgs, schedule_id: null },
        auth(),
      )
    ).ok,
  ).toBe(true);
  expect(mocks.manual).toHaveBeenCalledWith("project", expect.anything(), [keywordId], {
    gate: true,
    review: undefined,
    reviewPrincipal: { projectKeyId: "key" },
  });
});

it("publishes exactly the new schedule tools and the deprecated aliases", () => {
  const replacement = {
    list_prompt_tracker_schedules: "list_schedules",
    create_prompt_tracker_schedule: "create_schedule",
    update_prompt_tracker_schedule: "update_schedule",
    archive_prompt_tracker_schedule: "update_schedule",
    enable_sitemap_monitor: "update_schedule",
    disable_sitemap_monitor: "update_schedule",
  };
  const definitions = getMcpToolDefinitions();
  const newNames = scheduleCases.slice(0, -1).map(([name]) => name);
  expect(
    definitions
      .filter(({ name }) => /schedule|^(enable|disable)_sitemap_monitor$/.test(name))
      .map(({ name }) => name)
      .sort(),
  ).toEqual([...newNames, ...Object.keys(replacement)].sort());
  for (const [name, next] of Object.entries(replacement)) {
    const tool = definitions.find((candidate) => candidate.name === name);
    expect(tool?._meta).toEqual({ deprecated: true, replacement: next });
    expect(tool?.description).toContain(`Deprecated. Use ${next}`);
  }
  expect(
    definitions.find(({ name }) => name === "add_keywords")?.inputSchema.properties,
  ).toHaveProperty("schedule_id");
});

it("creates a rank schedule through the reviewed service and returns the shared resource", async () => {
  const response = await dispatchMcpTool(
    "create_schedule",
    { ...createArgs, project_id: projectId },
    auth(),
  );
  expect(response).toMatchObject({ ok: true, status: 201, payload: { id: rankId, kind: "rank" } });
  expect(mocks.create).toHaveBeenCalledWith(
    "project",
    expect.objectContaining({ id: "creator" }),
    {
      kind: "rank",
      input: expect.objectContaining({ name: "Daily", frequency: "daily", projectId }),
    },
    { atomic: true, gate: true, review: undefined, reviewPrincipal: { projectKeyId: "key" } },
  );
});

it.each([
  ["domain_rating", false],
  ["sitemap", true],
  ["search_console", false],
  ["page_indexing", true],
] as const)(
  "applies the existing %s control to a member's write-scoped toggle",
  async (kind, ok) => {
    mocks.project.mockResolvedValue(auth().project);
    const personal = {
      kind: "personal_token",
      user: { id: "user", email: "user@example.com", name: "Member", publicId: null },
      token: {
        id: "pat",
        name: "token",
        prefix: "token",
        publicId: null,
        scopes: ["write"],
        userId: "user",
      },
      memberships: [{ projectId: "project", role: "member" }],
    } as const;
    expect(
      await dispatchMcpTool(
        "update_schedule",
        { project_id: projectId, schedule_id: dataSyncPublicId(projectId, kind), state: "paused" },
        personal,
      ),
    ).toMatchObject(ok ? { ok: true, status: 200 } : { ok: false, status: 403 });
    expect(mocks.state).toHaveBeenCalledTimes(ok ? 1 : 0);
    if (ok)
      expect(mocks.state.mock.calls[0][4]).toEqual({
        kind: "data_sync",
        projectPublicId: projectId,
        syncKind: kind,
        publicWrite: true,
      });
  },
);

it.each([
  ["member", "write", false],
  ["admin", "write", false],
  ["admin", "admin", true],
] as const)(
  "checks admin-only schedule writes for a %s creator with %s scope",
  async (creatorRole, scope, ok) => {
    const key = { ...auth([scope]), creatorRole };
    const change = { schedule_id: ratingId, state: "paused" };
    const result = await dispatchMcpTool(
      "update_schedule",
      { project_id: projectId, ...change },
      key,
    );
    expect(result.status).toBe(ok ? 200 : 403);
    expect(mocks.state).toHaveBeenCalledTimes(ok ? 1 : 0);
    const preview = await dispatchMcpTool(
      "preview_schedule_change",
      {
        project_id: projectId,
        operation: "update_schedule",
        arguments: change,
      },
      key,
    );
    expect(preview.status).toBe(ok ? 200 : 403);
  },
);

it("allows member-level writes with a member creator's write-scoped key", async () => {
  const key = { ...auth(), creatorRole: "member" } as const;
  expect(
    await dispatchMcpTool("create_schedule", { project_id: projectId, ...createArgs }, key),
  ).toMatchObject({ status: 201 });
  expect(mocks.create).toHaveBeenCalledWith(
    "project",
    expect.objectContaining({ memberships: [{ projectId: "project", role: "member" }] }),
    expect.anything(),
    expect.anything(),
  );
});

it.each(["create_schedule", "update_schedule"] as const)(
  "requires the web payment review for an active native AI %s",
  async (operation) => {
    const aiId = "ais_a00000000000000000000000";
    mocks.membership.mockResolvedValue({ project: auth().project, role: "member" });
    mocks.get.mockResolvedValue({ id: aiId, kind: "ai", state: "active" });
    const mutate = operation === "create_schedule" ? mocks.create : mocks.update;
    mutate.mockRejectedValue(new ScheduleReviewRequiredError());
    const principal = { kind: "native_session", userId: "member", sessionId: "session" } as const;
    const configuration = {
      require_payment: false,
      prompt_ids: ["aip_a00000000000000000000000"],
      configurations: [
        {
          provider: "dataforseo",
          endpoint: "observe",
          engine: "chat_gpt",
          source: "consumer_scrape",
          model: null,
          parameters: {},
        },
      ],
      credential_connection_id: "conn_a00000000000000000000000",
      credential_version: "credential-revision",
      budget_revision: "budget-revision",
      consent_revision: "preview-revision",
      deadline: "2026-11-17T20:00:00.000Z",
    };
    const args = {
      ...(operation === "create_schedule"
        ? { kind: "ai", name: "Daily prompt review", state: "active" }
        : { schedule_id: aiId }),
      project_id: projectId,
      cadence: { cron_expression: "0 9 * * *", timezone: "UTC" },
      settings: { configuration, consent: true },
    };

    expect(await dispatchScheduleTool(operation, { ...args, review }, principal)).toMatchObject({
      status: 400,
      payload: { code: "schedule_command_required", detail: expect.stringContaining("web app") },
    });
    expect(mutate).not.toHaveBeenCalled();
    expect(
      await dispatchScheduleTool(operation, { ...args, state: "paused", review }, principal),
    ).toMatchObject({ status: 400, payload: { code: "schedule_command_required" } });
    expect(mutate).not.toHaveBeenCalled();

    // A programmatic credential keeps the public API policy: its own payment fields pass through.
    expect((await dispatchScheduleTool(operation, { ...args, review }, auth())).status).toBe(428);
    expect(mutate.mock.calls[0][operation === "create_schedule" ? 2 : 3]).toMatchObject({
      input: { configuration: { requirePayment: false } },
    });
    mutate.mockClear();

    const acceptedPayment = { quote_token: "reviewed-payment" };
    const result = await dispatchScheduleTool(
      operation,
      {
        ...args,
        settings: {
          consent: true,
          configuration: {
            ...configuration,
            payment_scope: "recurring",
            ...(operation === "update_schedule" ? { payment_schedule_id: aiId } : {}),
            payment_recurrence: { cron: "0 9 * * *", timezone: "UTC" },
            accepted_payment: acceptedPayment,
          },
        },
      },
      principal,
    );
    expect(result.status).toBe(428);
    expect(mutate.mock.calls[0][operation === "create_schedule" ? 2 : 3]).toMatchObject({
      input: {
        configuration: {
          requirePayment: true,
          acceptedPayment: { quoteToken: acceptedPayment.quote_token },
        },
      },
    });
  },
);

it("refuses the private ungated marker on programmatic writes", async () => {
  expect(
    await dispatchMcpTool(
      "create_schedule",
      {
        ...createArgs,
        project_id: projectId,
        review: "web_ungated",
      },
      auth(),
    ),
  ).toMatchObject({ ok: false, status: 400 });
  expect(mocks.create).not.toHaveBeenCalled();
});

it("refuses a scheduled keyword batch that also specifies a legacy cadence", async () => {
  const result = await dispatchMcpTool(
    "add_keywords",
    {
      project_id: projectId,
      schedule_id: rankId,
      keywords: ["phrase"],
      schedule: { frequency: "daily", cron_expression: null },
    },
    auth(),
  );
  expect(result).toMatchObject({ ok: false, status: 400 });
});

it.each([
  ["conflict", 409],
  ["forbidden", 403],
  ["invalid", 400],
])("returns a local monitor %s as a failed update", async (kind, status) => {
  mocks.state.mockResolvedValue({ kind });
  const result = await dispatchMcpTool(
    "update_schedule",
    {
      project_id: projectId,
      schedule_id: localId,
      state: "paused",
      expected_version: 7,
    },
    auth(),
  );
  expect(result).toMatchObject({ ok: false, status });
  expect(mocks.get).toHaveBeenCalledOnce();
});
