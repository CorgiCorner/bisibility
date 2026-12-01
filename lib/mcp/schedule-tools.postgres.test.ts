import type { ProjectKeyAuth } from "@/lib/api/auth";
import type { NativeSessionPrincipal } from "@/lib/api/native-session";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { seedReviewProject } from "@/lib/schedules/review-permit.postgres-fixture";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { dispatchScheduleTool } from "./schedule-tools";
import { dispatchMcpTool } from "./tools";
import type { JsonObject } from "./types";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ db: undefined as PrismaClient | undefined }));
vi.mock("@/lib/providers/crypto", async (original) => ({
  ...(await original<typeof import("@/lib/providers/crypto")>()),
  getPurposeSecretKeys: () => [Buffer.from("synthetic-schedule-review-key-0123456789")],
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: new Proxy(
    {},
    {
      get: (_target, key) => {
        const client = db();
        const value = client[key as keyof PrismaClient];
        return typeof value === "function" ? value.bind(client) : value;
      },
    },
  ),
}));
vi.mock("@/lib/redis/redis", () => ({ getRedisClient: async () => null }));

function db() {
  if (!state.db) throw new Error("Disposable schedule-tool database is not ready.");
  return state.db;
}

beforeAll(() => {
  const url = process.env.DATABASE_URL;
  if (
    !url ||
    ["DIRECT_URL", "PROVIDER_UI_TEST_DATABASE_URL"].some((key) => process.env[key] !== url)
  )
    throw new Error("Matching disposable fixture URLs are required.");
  const parsed = new URL(url);
  if (
    parsed.hostname !== "127.0.0.1" ||
    !/^\/(?:credits_fixture|cadence_fixture|w_\d+_\d+)$/.test(parsed.pathname) ||
    !parsed.port ||
    parsed.port === "5440"
  )
    throw new Error("A disposable loopback fixture is required.");
  state.db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
});
afterAll(async () => {
  await state.db?.$disconnect();
});

async function fixture() {
  const seed = await seedReviewProject(db());
  const project = await db().project.findUniqueOrThrow({ where: { id: seed.projectId } });
  const auth: ProjectKeyAuth = {
    kind: "project_key",
    creatorRole: "owner",
    apiKey: {
      id: `key-for-${project.id}`,
      name: "Fixture",
      prefix: "fixture",
      projectId: project.id,
      createdById: seed.actor.id,
      scopes: ["write"],
    },
    project,
  };
  const call = (
    name: string,
    args: JsonObject,
    authorization: ProjectKeyAuth | NativeSessionPrincipal = auth,
  ) => {
    const input = { ...args, project_id: seed.projectPublicId };
    // The assistant reaches schedule tools directly; MCP clients go through the tool router.
    return authorization.kind === "native_session"
      ? dispatchScheduleTool(name, input, authorization)
      : dispatchMcpTool(name, input, authorization);
  };
  const schedule = () =>
    db().checkSchedule.findUniqueOrThrow({ where: { publicId: seed.schedulePublicId } });
  const preview = async (
    operation: string,
    args: JsonObject,
    authorization?: ProjectKeyAuth | NativeSessionPrincipal,
  ) => {
    const result = await call(
      "preview_schedule_change",
      { operation, arguments: args },
      authorization,
    );
    expect(result).toMatchObject({
      ok: true,
      payload: { requires_review: true, preview_token: expect.any(String) },
    });
    const { preview_token, expected_revision, window_start } = result.payload;
    return { preview_token, expected_revision, window_start };
  };
  const receipts = () => db().scheduleReviewReceipt.count({ where: { projectId: project.id } });
  return { ...seed, auth, call, receipts, preview, schedule };
}

it.each(["owner-to-key", "key-to-owner", "key-to-key"])(
  "rejects a real review token across %s credentials",
  async (direction) => {
    const f = await fixture();
    const owner: NativeSessionPrincipal = {
      kind: "native_session",
      userId: f.actor.id,
      sessionId: "owner-assistant-session",
    };
    const otherKey = { ...f.auth, apiKey: { ...f.auth.apiKey, id: `other-${f.auth.apiKey.id}` } };
    const args = { schedule_id: f.schedulePublicId, cadence: { frequency: "daily" } };
    const review = await f.preview(
      "update_schedule",
      args,
      direction === "owner-to-key" ? owner : f.auth,
    );
    const recipient =
      direction === "owner-to-key" ? f.auth : direction === "key-to-owner" ? owner : otherKey;

    expect(await f.call("update_schedule", { ...args, review }, recipient)).toMatchObject({
      status: 409,
      payload: { code: "schedule_review_stale", reason: "preview_mismatch" },
    });
    expect((await f.schedule()).frequency).toBe("weekly");
    expect(await f.receipts()).toBe(0);
  },
);

it("records a project key and no user on a committed key review and its audit", async () => {
  const f = await fixture();
  const args = { schedule_id: f.schedulePublicId, cadence: { frequency: "daily" } };
  const review = await f.preview("update_schedule", args);
  expect(await f.call("update_schedule", { ...args, review })).toMatchObject({ status: 200 });
  expect
    .soft(await db().scheduleReviewReceipt.findMany({ where: { projectId: f.projectId } }))
    .toEqual([expect.objectContaining({ actorId: null })]);
  expect(
    await db().auditLog.findFirst({
      where: { projectId: f.projectId, action: "check_schedule.update" },
    }),
  ).toMatchObject({
    actorId: null,
    after: { credentialId: f.auth.apiKey.id, credentialKind: "project_key" },
  });
});

it("reviews an actual spend increase, rejects an old quote, and commits a decrease without review", async () => {
  const f = await fixture();
  const args = { schedule_id: f.schedulePublicId, cadence: { frequency: "daily" } };
  const before = await f.schedule();
  expect(await f.call("update_schedule", args)).toMatchObject({
    status: 428,
    payload: {
      code: "schedule_review_required",
      detail: expect.stringContaining("preview_schedule_change"),
    },
  });
  expect(await f.schedule()).toEqual(before);
  const old = await f.preview("update_schedule", args);
  expect(
    (await f.call("update_schedule", { schedule_id: f.schedulePublicId, name: "Renamed" })).ok,
  ).toBe(true);
  expect(await f.call("update_schedule", { ...args, review: old })).toMatchObject({
    status: 409,
    payload: {
      code: "schedule_review_stale",
      detail: expect.stringContaining("preview_schedule_change"),
    },
  });
  expect((await f.schedule()).frequency).toBe("weekly");
  expect(await f.receipts()).toBe(0);
  const review = await f.preview("update_schedule", args);
  expect(await f.call("update_schedule", { ...args, review })).toMatchObject({
    ok: true,
    payload: { id: f.schedulePublicId, cadence: { frequency: "daily" } },
  });
  expect(await f.receipts()).toBe(1);
  expect(
    await f.call("update_schedule", { schedule_id: f.schedulePublicId, state: "paused" }),
  ).toMatchObject({
    ok: true,
    payload: { id: f.schedulePublicId, state: "paused" },
  });
  expect(await f.receipts()).toBe(1);
});

it("adds keywords and assigns their schedule in the reviewed transaction", async () => {
  const f = await fixture();
  const args = {
    keywords: ["new search phrase"],
    device: "desktop",
    location_key: "US",
    schedule_id: f.schedulePublicId,
    idempotency_key: "add-keyword",
  };
  const { idempotency_key: _, ...previewArgs } = args;
  const where = { projectId: f.projectId, text: "new search phrase" };
  expect(await f.call("add_keywords", args)).toMatchObject({ status: 428 });
  expect(await db().keyword.count({ where })).toBe(0);
  const review = await f.preview("add_keywords", previewArgs);
  const otherKey = { ...f.auth, apiKey: { ...f.auth.apiKey, id: `other-${f.auth.apiKey.id}` } };
  expect(await f.call("add_keywords", { ...args, review }, otherKey)).toMatchObject({
    status: 409,
    payload: { code: "schedule_review_stale", reason: "preview_mismatch" },
  });
  expect(await db().keyword.count({ where })).toBe(0);
  const result = await f.call("add_keywords", { ...args, review });
  expect(result).toMatchObject({
    status: 201,
    payload: {
      created: 1,
      results: [{ keyword: { schedule: { schedule_id: f.schedulePublicId } } }],
    },
  });
  expect(await f.call("add_keywords", { ...args, review })).toEqual(result);
  expect(await f.receipts()).toBe(1);
  expect(
    await db().auditLog.findFirst({
      where: { projectId: f.projectId, action: "keyword.batch_add" },
    }),
  ).toMatchObject({
    actorId: null,
    after: { credentialId: f.auth.apiKey.id, credentialKind: "project_key", created: 1 },
  });
  const keyword = await db().keyword.findFirstOrThrow({ where });
  expect(keyword.checkScheduleId).toBe((await f.schedule()).id);
  expect(
    await f.call("set_keyword_schedule", { keyword_ids: [keyword.publicId], schedule_id: null }),
  ).toMatchObject({
    ok: true,
    payload: { updated: 1 },
  });
  expect((await db().keyword.findFirstOrThrow({ where })).checkScheduleId).toBeNull();

  const assignment = { keyword_ids: [keyword.publicId], schedule_id: f.schedulePublicId };
  expect(await f.call("set_keyword_schedule", assignment)).toMatchObject({ status: 428 });
  const assignmentReview = await f.preview("set_keyword_schedule", assignment);
  expect(
    await f.call("set_keyword_schedule", { ...assignment, review: assignmentReview }),
  ).toMatchObject({
    ok: true,
    payload: { updated: 1 },
  });
  expect(await f.receipts()).toBe(2);
});

it("clears an existing membership even when its rank schedule already uses manual cadence", async () => {
  const f = await fixture();
  await db().checkSchedule.update({
    where: { publicId: f.schedulePublicId },
    data: { frequency: "manual" },
  });
  const where = { projectId: f.projectId, text: "rank tracker" };
  const keyword = await db().keyword.findFirstOrThrow({ where });
  expect(keyword.checkScheduleId).toBe((await f.schedule()).id);
  expect(
    await f.call("set_keyword_schedule", {
      keyword_ids: [keyword.publicId],
      schedule_id: null,
    }),
  ).toMatchObject({ ok: true, payload: { updated: 1 } });
  expect((await db().keyword.findFirstOrThrow({ where })).checkScheduleId).toBeNull();
});
