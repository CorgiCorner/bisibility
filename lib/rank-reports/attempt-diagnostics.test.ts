import { beforeEach, describe, expect, it, vi } from "vitest";
import { readAttemptDiagnosticsFor } from "./attempt-diagnostics";

const { findFirst, authorize } = vi.hoisted(() => ({
  findFirst: vi.fn(),
  authorize: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: (read: (tx: unknown) => unknown) => read({ rankCheck: { findFirst } }) },
}));
vi.mock("./access", () => ({ authorizeRankReportScope: authorize }));

const context = { actor: { id: "reader" }, transport: "session" } as const;
const input = {
  projectId: "prj_aaaaaaaaaaaaaaaaaaaaaaaa",
  keywordId: "kw_aaaaaaaaaaaaaaaaaaaaaaaa",
  checkId: "check_aaaaaaaaaaaaaaaaaaaaaaaa",
};
const run = { projectId: "project", publicId: "rcr_aaaaaaaaaaaaaaaaaaaaaaaa", deletedAt: null };
const check = {
  status: "failed",
  provider: "dataforseo",
  error: "Provider check failed.",
  attempts: null,
  queuedTasks: [],
  run: null,
  runItem: { blockedReason: "send_unconfirmed", keywordId: "keyword", run },
};

beforeEach(() => {
  vi.clearAllMocks();
  authorize.mockResolvedValue({ project: { id: "project" }, keywords: [{ id: "keyword" }] });
});

describe("check-log diagnostics", () => {
  it("uses the exact run-item relation and bounds the saved provider error", async () => {
    findFirst.mockResolvedValue({
      ...check,
      attempts: [
        {
          provider: "dataforseo",
          message:
            'DataForSEO task submission failed with HTTP 503, status 50301: upstream unavailable. Sent parameters: {"keyword":"private"}',
        },
        { provider: "serpapi", message: "HTTP 429" },
      ],
    });

    await expect(readAttemptDiagnosticsFor(context, input)).resolves.toEqual({
      runId: run.publicId,
      message:
        "DataForSEO task submission failed with HTTP 503, status 50301: upstream unavailable.",
      httpStatus: "503",
      providerStatus: "50301",
      resultUnconfirmed: true,
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { publicId: input.checkId, keywordId: "keyword" },
      }),
    );
  });

  it("uses only queued task errors from the recorded provider", async () => {
    findFirst.mockResolvedValue({
      ...check,
      queuedTasks: [
        { batch: { provider: "serpapi" }, error: "HTTP 429 from a different provider" },
        { batch: { provider: "dataforseo" }, error: "HTTP 503 on the second read" },
        { batch: { provider: "dataforseo" }, error: "HTTP 500 on the first read" },
      ],
    });
    await expect(readAttemptDiagnosticsFor(context, input)).resolves.toMatchObject({
      message: "HTTP 503 on the second read",
      httpStatus: "503",
    });
  });

  it("preserves an ambiguous failure without inventing codes or linking a deleted run", async () => {
    findFirst.mockResolvedValue({
      ...check,
      error: "The result could not be confirmed.",
      runItem: { ...check.runItem, run: { ...run, deletedAt: new Date() } },
    });
    await expect(readAttemptDiagnosticsFor(context, input)).resolves.toEqual({
      runId: null,
      message: "The result could not be confirmed.",
      httpStatus: null,
      providerStatus: null,
      resultUnconfirmed: true,
    });
  });

  it("returns no evidence for an unrelated check", async () => {
    findFirst.mockResolvedValue(null);
    await expect(readAttemptDiagnosticsFor(context, input)).rejects.toThrow();
  });
});
