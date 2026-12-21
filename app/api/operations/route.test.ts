import { notFound } from "next/dist/client/components/not-found";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  canReadStream: vi.fn(),
  readRankDataRevision: vi.fn(),
  readOperationSnapshot: vi.fn(),
  resolveProjectAccess: vi.fn(),
}));

vi.mock("@/lib/realtime/stream-access", () => ({ canReadStream: mocks.canReadStream }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/queries/_auth", () => ({ resolveProjectAccess: mocks.resolveProjectAccess }));
vi.mock("@/lib/rank-check/runs/snapshot", () => ({
  readOperationSnapshot: mocks.readOperationSnapshot,
  readRankDataRevision: mocks.readRankDataRevision,
}));

describe("GET operations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.canReadStream.mockResolvedValue(true);
    mocks.readRankDataRevision.mockResolvedValue("rank-revision");
    mocks.getSession.mockResolvedValue({ session: { id: "session" }, user: { id: "user_1" } });
    mocks.resolveProjectAccess.mockResolvedValue({
      mode: "member",
      projectId: "project_1",
      publicId: "prj_1",
    });
    mocks.readOperationSnapshot.mockResolvedValue([
      {
        capabilities: { pause: true, resume: false, retry: false },
        id: "import_1",
        kind: "gsc_import",
        presentation: { action: "pause", supportingText: "Import is running.", title: "Importing" },
        property: "sc-domain:example.com",
        progress: { done: 2, total: 4 },
        state: "running",
      },
    ]);
  });

  it("rejects anonymous requests without reading project data", async () => {
    mocks.getSession.mockResolvedValue(null);

    const response = await GET(new Request("https://example.com/api/operations?project=prj_1"));

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.resolveProjectAccess).not.toHaveBeenCalled();
  });

  it("returns the operation event payload shape without shared caching", async () => {
    const response = await GET(new Request("https://example.com/api/operations?project=prj_1"));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({
      rankDataRevision: "rank-revision",
      operations: [
        {
          capabilities: { pause: true, resume: false, retry: false },
          id: "import_1",
          kind: "gsc_import",
          presentation: {
            action: "pause",
            supportingText: "Import is running.",
            title: "Importing",
          },
          property: "sc-domain:example.com",
          progress: { done: 2, total: 4 },
          state: "running",
        },
      ],
    });
    expect(mocks.resolveProjectAccess).toHaveBeenCalledWith("prj_1");
    expect(mocks.readOperationSnapshot).toHaveBeenCalledWith("project_1", "user_1");
  });

  it("preserves the real framework not-found response for a foreign project", async () => {
    mocks.resolveProjectAccess.mockImplementation(() => notFound());

    await expect(
      GET(new Request("https://example.com/api/operations?project=prj_foreign")),
    ).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(mocks.readOperationSnapshot).not.toHaveBeenCalled();
  });

  it.each(["before", "after"])("rejects revoked access %s the data read", async (when) => {
    if (when === "before") mocks.canReadStream.mockResolvedValue(false);
    else mocks.canReadStream.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const response = await GET(new Request("https://example.com/api/operations?project=prj_1"));
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain("rank-revision");
    expect(mocks.readRankDataRevision).toHaveBeenCalledTimes(when === "before" ? 0 : 1);
  });

  it("returns a non-cacheable degraded response when the snapshot cannot be read", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      mocks.readOperationSnapshot.mockRejectedValue(new Error("snapshot unavailable"));

      const response = await GET(new Request("https://example.com/api/operations?project=prj_1"));

      expect(response.status).toBe(500);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(errorSpy).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("logs redacted database diagnostics when reading operations fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const redactedSourceUrl = ["postgres", "admin:supersecret@db.internal:5432/app"].join("://");
      const error = Object.assign(
        new Error(`${redactedSourceUrl} failed: invalid input syntax for type bigint: "1.5"`),
        { code: "P2010", meta: { code: "22P02" } },
      );
      mocks.readOperationSnapshot.mockRejectedValue(error);

      const response = await GET(new Request("https://example.com/api/operations?project=prj_1"));

      expect(response.status).toBe(500);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const [label, details] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
      expect(label).toBe("[api/operations] Failed to read operations");
      expect(details).toMatchObject({
        databaseCode: "22P02",
        errorCode: "P2010",
        errorName: "Error",
        projectRef: "prj_1",
      });
      expect(String(details.message)).toContain("invalid input syntax for type bigint");
      expect(String(details.message)).not.toContain("supersecret");
      expect(String(details.stack ?? "")).not.toContain("supersecret");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
