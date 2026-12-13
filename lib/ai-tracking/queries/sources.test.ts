import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  competitors: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  overrides: vi.fn(),
  plan: vi.fn(),
  project: vi.fn(),
  report: vi.fn(),
  searchConsolePages: vi.fn(),
  topics: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    aiSourcePlanItem: { findMany: mocks.plan },
    aiSourceTypeOverride: { findMany: mocks.overrides },
    aiTopic: { findMany: mocks.topics },
    aiTrackingSample: { findFirst: mocks.findFirst, findMany: mocks.findMany },
    competitor: { findMany: mocks.competitors },
    project: { findUnique: mocks.project },
  },
}));

vi.mock("./search-console-context", () => ({
  readAiVisibilitySearchConsolePages: mocks.searchConsolePages,
}));

vi.mock("@/lib/observability/server-message", () => ({ reportServerMessage: mocks.report }));

import { AI_VISIBILITY_OVERVIEW_ANSWER_LIMIT } from "../overview-model";
import { loadAiVisibilitySources } from "./sources";

function sample(id: string) {
  return {
    answerText: "Acme",
    citations: [{ url: "https://www.notes.example.org/a" }],
    engine: "chat_gpt",
    finishedAt: new Date("2026-10-19T00:00:00.000Z"),
    id,
    plan: {
      provider: "dataforseo",
      requestedParameters: { language_code: "en", location_name: "United States" },
    },
    promptRevision: { text: "best tools" },
    receipt: { amountUsd: "0.001" },
  };
}

describe("loadAiVisibilitySources", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.project.mockResolvedValue({
      brandAliases: [],
      brandExcludedNames: [],
      domain: "acme.example.com",
      name: "Acme",
    });
    mocks.competitors.mockResolvedValue([]);
    mocks.topics.mockResolvedValue([]);
    mocks.overrides.mockResolvedValue([]);
    mocks.plan.mockResolvedValue([]);
    mocks.findFirst.mockResolvedValue({ id: "present" });
    mocks.searchConsolePages.mockResolvedValue({ connected: false, byPage: new Map() });
    mocks.findMany.mockResolvedValue([sample("sample_1")]);
  });

  it("reuses the overview answer limit and reports one extra row as truncation", async () => {
    mocks.findMany.mockImplementation((args: { take?: number }) =>
      Promise.resolve(
        Array.from({ length: args.take ?? 0 }, (_, index) => sample(`sample_${index}`)),
      ),
    );
    const loaded = await loadAiVisibilitySources({
      canWrite: false,
      now: new Date("2026-11-10T00:00:00.000Z"),
      projectId: "project",
      query: { prompts: "unbranded", range: "7d" },
    });
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: AI_VISIBILITY_OVERVIEW_ANSWER_LIMIT + 1 }),
    );
    expect(loaded.sources.truncated).toBe(true);
    expect(loaded.sources.totalAnswers).toBe(AI_VISIBILITY_OVERVIEW_ANSWER_LIMIT);
    expect(loaded.sources.rows).toEqual([
      expect.objectContaining({
        answers: AI_VISIBILITY_OVERVIEW_ANSWER_LIMIT,
        domain: "example.org",
      }),
    ]);
    expect(loaded.canWrite).toBe(false);
    expect(loaded.filters.promptKind).toBe("unbranded");
  });

  it("keeps citation columns available when the AI Search read fails", async () => {
    const owned = "https://acme.example.com/guide";
    mocks.findMany.mockResolvedValue([{ ...sample("sample_1"), citations: [{ url: owned }] }]);
    mocks.searchConsolePages.mockRejectedValueOnce(new Error("AI page read failed"));
    const loaded = await loadAiVisibilitySources({
      canWrite: false,
      now: new Date("2026-11-10T00:00:00Z"),
      projectId: "project",
      query: {},
    });
    expect(loaded.sources.totalAnswers).toBe(1);
    expect(loaded.sources.pages).toEqual([expect.objectContaining({ url: owned })]);
    expect(loaded.sources.pages[0]?.gscAi).toBeUndefined();
    expect(mocks.report).toHaveBeenCalledOnce();
  });

  it("batches only listed owned URLs and joins Google metrics by URL", async () => {
    const owned = "https://acme.example.com/guide";
    const other = "https://example.org/guide";
    const metrics = { clicks: 4, impressions: 120 };
    mocks.searchConsolePages.mockResolvedValue({
      connected: true,
      byPage: new Map([[owned, metrics]]),
    });
    mocks.findMany.mockResolvedValue([
      { ...sample("sample_1"), citations: [{ url: owned }, { url: other }] },
    ]);
    const now = new Date("2026-11-10T00:00:00.000Z");
    const loaded = await loadAiVisibilitySources({
      canWrite: false,
      now,
      projectId: "project",
      query: { engine: "chat_gpt", range: "7d" },
    });
    expect(mocks.searchConsolePages).toHaveBeenCalledTimes(1);
    expect(mocks.searchConsolePages).toHaveBeenCalledWith(
      { projectId: "project", now, from: new Date("2026-11-03T00:00:00.000Z") },
      [owned],
    );
    expect(loaded.searchConsoleConnected).toBe(true);
    expect(loaded.sources.pages.find(({ url }) => url === owned)?.gscAi).toEqual(metrics);
    expect(loaded.sources.pages.find(({ url }) => url === other)?.gscAi).toBeUndefined();
  });
});
