import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  inspect: vi.fn(),
  readSitemaps: vi.fn(),
  rate: vi.fn(),
  scope: vi.fn(),
  readable: vi.fn(),
  connection: vi.fn(),
  detail: vi.fn(),
  list: vi.fn(),
}));
vi.mock("@/lib/search-index/read-sitemaps", () => ({ readProjectSitemaps: mocks.readSitemaps }));
vi.mock("@/lib/api/ratelimit", () => ({ consume: mocks.rate }));
vi.mock("./_shared", () => ({
  getActionActor: async () => ({ id: "actor" }),
  requireProjectScope: mocks.scope,
}));
vi.mock("@/lib/queries/_auth", () => ({ requireReadableProject: mocks.readable }));
vi.mock("@/lib/search-index/service", () => ({
  inspectSearchIndexUrls: mocks.inspect,
  connectionForProject: mocks.connection,
}));
vi.mock("@/lib/search-index/ui-storage", () => ({ storedIndexingDetail: mocks.detail }));
vi.mock("@/lib/search-index/urls", () => ({ listPageIndexingUrls: mocks.list }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  GscPlatformPropertyError,
  GscPropertyUrlError,
} from "@/lib/providers/analytics/gsc-property-membership";
import {
  inspectPageIndexingUrls,
  loadPageIndexingDetail,
  readPageIndexingSitemaps,
} from "./page-indexing";

const requestAccess = vi.hoisted(() => ({
  assertOperationAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertOperationAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
  assertRequestAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertRequestAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
}));
vi.mock("@/lib/operations/access-extension", () => ({
  ...requestAccess,
  withRequestAccessScope: <T>(run: () => Promise<T>) => run(),
}));
beforeEach(() => {
  for (const check of Object.values(requestAccess)) check.mockReset();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.scope.mockResolvedValue({ id: "internal", publicId: "prj_test" });
  mocks.readable.mockResolvedValue({ project: { id: "internal", publicId: "prj_test" } });
  mocks.rate.mockResolvedValue({ success: true });
  mocks.readSitemaps.mockResolvedValue(undefined);
  mocks.connection.mockResolvedValue({ property: "sc-domain:example.com" });
  mocks.inspect.mockResolvedValue({ results: [{ url: "https://example.com", error: null }] });
});
describe("inspection action boundary", () => {
  it("enforces the same member write capability and calls the stage 1 service", async () => {
    await expect(
      inspectPageIndexingUrls({ projectId: "prj_test", urls: ["https://example.com"] }),
    ).resolves.toEqual([{ url: "https://example.com", status: "success" }]);
    expect(mocks.scope).toHaveBeenCalledWith({ id: "actor" }, "update", "prj_test", {
      type: "project",
    });
    expect(mocks.inspect).toHaveBeenCalledWith(
      "internal",
      { urls: ["https://example.com"] },
      "actor",
    );
  });
  it("rejects more than ten URLs before any live service call", async () => {
    await expect(
      inspectPageIndexingUrls({
        projectId: "prj_test",
        urls: Array(11).fill("https://example.com"),
      }),
    ).rejects.toThrow();
    expect(mocks.inspect).not.toHaveBeenCalled();
  });
  it("does not inspect when authorization fails", async () => {
    mocks.scope.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(
      inspectPageIndexingUrls({ projectId: "prj_test", urls: ["https://example.com"] }),
    ).rejects.toThrow("Forbidden");
    expect(mocks.inspect).not.toHaveBeenCalled();
  });
  it("loads the drawer exclusively from stored history", async () => {
    mocks.detail.mockResolvedValue({ url: "https://example.com", history: { changes: [] } });
    await loadPageIndexingDetail({ projectId: "prj_test", url: "https://example.com" });
    expect(mocks.detail).toHaveBeenCalledWith(
      "internal",
      "sc-domain:example.com",
      "https://example.com",
    );
    expect(mocks.inspect).not.toHaveBeenCalled();
  });
  it("returns a platform-property refusal for an inspection from a stale website view", async () => {
    mocks.inspect.mockRejectedValueOnce(new GscPlatformPropertyError());
    const urls = ["https://example.com/", "https://example.org/"];
    await expect(inspectPageIndexingUrls({ projectId: "prj_test", urls })).resolves.toEqual(
      urls.map((url) => ({ url, status: "failure", reason: "platform_property" })),
    );
  });
  it("translates outside-property rejection without exposing transport messages", async () => {
    mocks.inspect.mockRejectedValueOnce(new GscPropertyUrlError());
    await expect(
      inspectPageIndexingUrls({ projectId: "prj_test", urls: ["https://outside.test"] }),
    ).resolves.toEqual([{ url: "https://outside.test", status: "outside" }]);
  });
  it.each([
    [{ code: "inspection_daily_limit" }, "daily"],
    [{ code: "provider_rate_limited", scope: "daily" }, "daily"],
    [{ code: "provider_rate_limited", scope: "minute" }, "minute"],
    [{ code: "inspection_failed" }, "failure"],
  ])("maps documented error %s", async (error, status) => {
    mocks.inspect.mockResolvedValueOnce({ results: [{ url: "https://example.com", error }] });
    expect(
      await inspectPageIndexingUrls({ projectId: "prj_test", urls: ["https://example.com"] }),
    ).toEqual([{ url: "https://example.com", status }]);
  });
});

describe("explicit sitemap read", () => {
  it("returns activation_required before the sitemap limiter or discovery adapter", async () => {
    const access = requestAccess.assertRequestAccess.mockRejectedValueOnce(
      new OperationAccessDeniedError({ reason: "activation_required" }),
    );
    await expect(readPageIndexingSitemaps({ projectId: "prj_test" })).resolves.toEqual({
      status: "activation_required",
    });
    expect(access).toHaveBeenCalledExactlyOnceWith("internal");
    expect(mocks.rate).toHaveBeenCalledTimes(0);
    expect(mocks.readSitemaps).toHaveBeenCalledTimes(0);
    access.mockRestore();
  });
  it("uses the authorized internal project and does not run an inspection", async () => {
    expect(await readPageIndexingSitemaps({ projectId: "prj_test" })).toEqual({ status: "ok" });
    expect(mocks.readable).toHaveBeenCalledWith("prj_test");
    expect(mocks.readSitemaps).toHaveBeenCalledWith("internal");
    expect(mocks.inspect).not.toHaveBeenCalled();
  });
  it("does not call Google when access is denied", async () => {
    mocks.readable.mockRejectedValueOnce(new Error("forbidden"));
    await expect(readPageIndexingSitemaps({ projectId: "prj_test" })).rejects.toThrow("forbidden");
    expect(mocks.readSitemaps).not.toHaveBeenCalled();
    expect(mocks.rate).not.toHaveBeenCalled();
  });
  it("limits repeated reads before calling the provider", async () => {
    mocks.rate.mockResolvedValueOnce({ success: false });
    expect(await readPageIndexingSitemaps({ projectId: "prj_test" })).toEqual({
      status: "rate_limited",
    });
    expect(mocks.readSitemaps).not.toHaveBeenCalled();
  });
  it("returns an expected refusal for platform properties without logging an error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.readSitemaps.mockRejectedValueOnce(new GscPlatformPropertyError());
      await expect(readPageIndexingSitemaps({ projectId: "prj_test" })).resolves.toEqual({
        status: "platform_property",
      });
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it("does not expose raw provider failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.readSitemaps.mockRejectedValueOnce(
      Object.assign(new Error("Sitemap unavailable"), {
        code: "UNAVAILABLE",
        status: 503,
        config: { headers: { Authorization: "Bearer test-secret" } },
        response: { data: "private response" },
      }),
    );
    expect(await readPageIndexingSitemaps({ projectId: "prj_test" })).toEqual({ status: "error" });
    expect(log).toHaveBeenCalledExactlyOnceWith("[search-index] sitemap read failed", {
      name: "Error",
      code: "UNAVAILABLE",
      status: 503,
      message: "Sitemap unavailable",
      projectId: "internal",
    });
    log.mockRestore();
  });
});
