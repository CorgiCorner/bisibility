vi.mock("./router", async (importOriginal) =>
  (await import("./response-capture.test-support")).captureRouter(await importOriginal()),
);

import type { DataSourceStatus } from "@/lib/data-sources/model";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  hydrate: vi.fn(),
  load: vi.fn(),
  movers: vi.fn(),
  notifications: vi.fn(),
  projects: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("./auth", async (original) => ({
  ...(await original<typeof import("./auth")>()),
  authenticateBearer: mocks.authenticate,
}));
vi.mock("@/lib/data-sources/load", () => ({ loadDataSources: mocks.load }));
vi.mock("@/lib/queries/rank-movers", () => ({ loadRankMovers: mocks.movers }));
vi.mock("@/lib/data-sources/refresh", () => ({ refreshDataSources: mocks.refresh }));
vi.mock("@/lib/queries/projects-overview-hydrate", () => ({
  hydrateProjectsOverview: mocks.hydrate,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    notification: { groupBy: mocks.notifications },
    project: { findFirst: mocks.projects, findMany: mocks.projects, findUnique: mocks.projects },
  },
}));
vi.mock("./ratelimit", () => ({
  checkRateLimit: async () => ({ success: true, headers: new Headers() }),
}));

import { handleApiRequest } from "./router";

const at = new Date("2026-12-22T10:00:00.000Z");
const publicId = "prj_a00000000000000000000000";
const project = {
  createdAt: at,
  defaultForUsers: [{ id: "user" }],
  domain: "example.com",
  id: "internal",
  isSample: false,
  members: [{ role: "viewer" }],
  name: "Example",
  ownerId: "owner",
  publicId,
  updatedAt: at,
  writeMode: "active",
};
const sources: DataSourceStatus[] = [
  {
    id: "search_console",
    lastSuccessAt: at,
    nextAt: at,
    reason: null,
    refresh: "free",
    refreshing: false,
    state: "ok",
  },
  {
    id: "analytics",
    lastSuccessAt: null,
    nextAt: null,
    reason: null,
    refresh: "free",
    refreshing: false,
    state: "not_connected",
  },
];
const projectKey = (scopes: string[]) => ({
  apiKey: { id: "key", name: "Key", prefix: "key", projectId: "internal", scopes },
  creatorRole: "owner",
  kind: "project_key",
  project,
});
const personal = {
  kind: "personal_token",
  memberships: [{ projectId: "internal", role: "viewer" }],
  token: { id: "token", scopes: ["read"], userId: "user" },
  user: { email: "user@example.com", id: "user", name: "Example", publicId: "usr_a" },
};

function call(method: "GET" | "POST", path: string, body?: unknown) {
  return handleApiRequest(
    new Request(`https://example.com/api/v1/${path}`, {
      headers: { "Content-Type": "application/json" },
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    (path.split("?")[0] ?? "").split("/"),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.load.mockResolvedValue(new Map([["internal", sources]]));
  mocks.notifications.mockResolvedValue([{ _count: { _all: 3 }, projectId: "internal" }]);
  mocks.projects.mockResolvedValue([project]);
  mocks.hydrate.mockResolvedValue([
    {
      domainRating: 41,
      domainVerified: true,
      gsc: {
        avgPosition: 8.2,
        clicks: 120,
        clicksDelta: 12,
        clicksSeries: [50, 70],
        impressions: 4000,
        impressionsDelta: null,
      },
      isDefault: true,
      isSample: false,
      publicId,
      siteAudit: { errors: 1, healthScore: 96, pages: 25, partial: false, warnings: 4 },
      tracked: {
        avgPosition: 7.5,
        checked: 9,
        declined: 2,
        improved: 3,
        lastCheckedAt: at.toISOString(),
        top3: 2,
        top4_10: 4,
        total: 10,
      },
    },
  ]);
});

describe("project summaries API", () => {
  it("returns metrics, unread alerts and freshness with a read token", async () => {
    mocks.authenticate.mockResolvedValue(personal);
    const response = await call("GET", "me/project-summaries");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json();
    expect(body.meta).toEqual({ next_cursor: null });
    expect(body.data[0]).toMatchObject({
      data_sources: [{ id: "search_console", state: "ok" }, { state: "not_connected" }],
      id: publicId,
      metrics: { rankings: { keyword_count: 10, top_10_count: 6, top_3_count: 2 } },
      role: "viewer",
      unread_alert_count: 3,
    });
    expect(JSON.stringify(body)).not.toContain('"internal"');
  });

  it("is a personal route and caps the page at 50 projects", async () => {
    mocks.authenticate.mockResolvedValueOnce(projectKey(["admin"]));
    expect((await call("GET", "me/project-summaries")).status).toBe(404);
    mocks.authenticate.mockResolvedValue(personal);
    expect((await call("GET", "me/project-summaries?limit=50")).status).toBe(200);
    expect(mocks.projects).toHaveBeenLastCalledWith(expect.objectContaining({ take: 51 }));
    await call("GET", "me/project-summaries?limit=500");
    expect(mocks.projects).not.toHaveBeenCalledWith(expect.objectContaining({ take: 501 }));
  });
});

describe("project data freshness and refresh API", () => {
  it("reads freshness with a read key and hides other projects", async () => {
    mocks.authenticate.mockResolvedValue(projectKey(["read"]));
    const response = await call("GET", `projects/${publicId}/data-sources`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ project_id: publicId, sources: [{}, {}] });
    const other = await call("GET", "projects/prj_b00000000000000000000000/data-sources");
    expect([403, 404]).toContain(other.status);
    expect(mocks.load).toHaveBeenCalledOnce();
  });

  it("refreshes every free source by default and returns what happened", async () => {
    mocks.authenticate.mockResolvedValue(projectKey(["read", "write"]));
    mocks.refresh.mockResolvedValue([
      { id: "search_console", nextAllowedAt: null, reason: null, status: "queued" },
      { id: "analytics", nextAllowedAt: at.toISOString(), reason: "cooldown", status: "skipped" },
    ]);
    const response = await call("POST", `projects/${publicId}/refresh`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      project_id: publicId,
      sources: [
        { id: "search_console", next_allowed_at: null, reason: null, status: "queued" },
        {
          id: "analytics",
          next_allowed_at: at.toISOString(),
          reason: "cooldown",
          status: "skipped",
        },
      ],
    });
    expect(mocks.refresh).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "internal",
        sources: ["search_console", "analytics"],
      }),
    );
  });

  it.each([
    { sources: ["rankings"] },
    { sources: ["site_audit"] },
    { sources: [] },
    { force: true },
  ])("rejects a paid, unknown or empty request before any work: %o", async (body) => {
    mocks.authenticate.mockResolvedValue(projectKey(["read", "write"]));
    expect((await call("POST", `projects/${publicId}/refresh`, body)).status).toBe(400);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("needs the write scope", async () => {
    mocks.authenticate.mockResolvedValue(projectKey(["read"]));
    expect((await call("POST", `projects/${publicId}/refresh`)).status).toBe(403);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses a viewer whose token may write", async () => {
    mocks.projects.mockResolvedValue(project);
    mocks.authenticate.mockResolvedValue({
      ...personal,
      token: { ...personal.token, scopes: ["read", "write"] },
    });
    const response = await call("POST", `projects/${publicId}/refresh`);
    expect(response.status).toBe(403);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("rank movers API", () => {
  const move = {
    countryCode: "US",
    device: "desktop",
    fromCheckedAt: at,
    fromPosition: 9,
    keyword: "shoes",
    keywordPublicId: "kw_a00000000000000000000000",
    locationKey: "US",
    locationName: "United States",
    movement: "up",
    toCheckedAt: at,
    toPosition: 4,
  };

  it("lists gains and drops with a read key", async () => {
    mocks.authenticate.mockResolvedValue(projectKey(["read"]));
    mocks.movers.mockResolvedValue({
      comparedCount: 5,
      downCount: 1,
      drops: [{ ...move, movement: "left", toPosition: null }],
      gains: [move],
      upCount: 1,
    });
    const response = await call(
      "GET",
      `projects/${publicId}/rank-movers?period=28&device=desktop&location_key=US&limit=3`,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      compared_count: 5,
      drops: [{ change: null, movement: "left", to_position: null }],
      gains: [{ change: 5, keyword: "shoes", movement: "up" }],
      period_days: 28,
      project_id: publicId,
    });
    expect(mocks.movers).toHaveBeenCalledWith(
      expect.objectContaining({
        device: "desktop",
        limit: 3,
        locationKey: "US",
        periodDays: 28,
        projectId: "internal",
      }),
    );
  });

  it.each(["period=14", "limit=51", "device=tablet", "location_key=US/a/b/c/d"])(
    "rejects %s before any work",
    async (query) => {
      mocks.authenticate.mockResolvedValue(projectKey(["read"]));
      const response = await call("GET", `projects/${publicId}/rank-movers?${query}`);
      expect(response.status).toBe(400);
      expect(mocks.movers).not.toHaveBeenCalled();
    },
  );
});
