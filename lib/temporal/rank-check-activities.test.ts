import { assertDefinitionExecutionPermit } from "@/lib/measurement-definitions/worker-claim";
import { adoptedTimestampQuery } from "@/lib/metering/read.test-fixture";
import { markRecoveryAttemptStopped } from "@/lib/provider-evidence/recovery/capture";
import {
  definitionActivityContextFixture,
  definitionClaimQueryFixture,
} from "@/lib/rank-check/definition-claim.test-fixture";
import { admittedDefinitionSourceFixture } from "@/lib/rank-check/definition-policy.test-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectReadOnlyError } from "../deployment/project-write-mode";
import { projectFundingTag } from "../metering/project-funding-budgets";
import { meteringNamespace } from "../metering/runtime";
import { WeeklyRequestCapError } from "../operations/weekly-request-error";
import {
  PROJECT_DOMAIN_REQUIRED_MESSAGE,
  ProjectDomainRequiredError,
} from "../projects/tracked-domain";
import { ownAllocationTag } from "../provider-usage/credential-version";
import {
  DeploymentAdmissionExhaustedError,
  OwnProviderKeyRequiredError,
} from "../providers/execution-extension-errors";
import { ProviderRateLimitedError } from "../providers/rate-limit";
import { ProviderUsagePersistenceError, readObservedResponse } from "../providers/usage";
import { BudgetExhaustedError } from "../rank-check/budget";
import { ProviderChainError } from "../rank-check/fallback";
import { RankCheckClosedBeforePersistenceError } from "../rank-check/persistence-errors";
import {
  AUTOMATIC_EXECUTION_DISABLED_FAILURE,
  authorizeRankCheckExecutionActivity,
  BUDGET_EXHAUSTED_FAILURE,
  createRunningRankCheckActivity,
  discardRankCheckActivity,
  failRankCheckActivity,
  PROJECT_DOMAIN_REQUIRED_FAILURE,
  PROJECT_READ_ONLY_FAILURE,
  PROVIDER_AUTH_FAILURE,
  PROVIDER_BILLING_FAILURE,
  PROVIDER_RATE_LIMITED_FAILURE,
  RANK_CHECK_CLOSED_FAILURE,
  runRankCheckActivity,
} from "./rank-check-activities";

vi.mock("@/lib/provider-evidence/recovery/capture", () => ({
  markRecoveryAttemptStopped: vi.fn(),
  captureRecoveryCandidate: vi.fn(),
  acknowledgeOriginalRankAttempt: vi.fn(),
  originalRankAttemptSnapshot: vi.fn(async () => []),
}));

const mocks = vi.hoisted(() => ({
  preflight: vi.fn(),
  currentBudgets: vi.fn(),
  loadProviderRateContext: vi.fn(),
  nativeCosts: vi.fn(),
  notifyDeferredRankCheckOps: vi.fn(),
  notifyFailedRankCheckOps: vi.fn(),
  paidProvider: { fetchRank: vi.fn() },
  persistProviderResult: vi.fn(),
  persistFailedRankCheck: vi.fn(),
  publishOperationChanged: vi.fn(() => Promise.resolve()),
  resolveExpectedUrlForKeyword: vi.fn(),
  prisma: {
    $executeRaw: vi.fn(),
    $queryRawUnsafe: vi.fn(),
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    auditLog: { create: vi.fn() },
    keyword: { findMany: vi.fn(), findUnique: vi.fn() },
    project: { findUnique: vi.fn() },
    projectMarket: { findMany: vi.fn() },
    providerConnection: { findFirst: vi.fn() },
    rankCheck: {
      create: vi.fn(),
      delete: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    rankCheckRun: { create: vi.fn(), updateMany: vi.fn() },
    rankCheckRunItem: { findUnique: vi.fn(), updateMany: vi.fn() },
  },
  runKeywordCheckWithFallback: vi.fn(),
}));

vi.mock("../providers/execution-extension", () => ({
  preflightDeploymentRankExecution: mocks.preflight,
}));
vi.mock("../db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("../metering/store/budgets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../metering/store/budgets")>()),
  currentBudgets: mocks.currentBudgets,
}));
vi.mock("../expected-url/keyword", () => ({
  resolveExpectedUrlForKeyword: mocks.resolveExpectedUrlForKeyword,
}));
vi.mock("../notifications/realtime", () => ({
  publishOperationChanged: mocks.publishOperationChanged,
}));
vi.mock("../provider-rates/connection-context", () => ({
  loadProviderRateContext: mocks.loadProviderRateContext,
}));
vi.mock("../provider-rates/native-rank-request", () => ({
  loadNativeRankRequestCosts: mocks.nativeCosts,
}));
vi.mock("../rank-check/fallback", async () => {
  const actual =
    await vi.importActual<typeof import("../rank-check/fallback")>("../rank-check/fallback");
  return { ...actual, runKeywordCheckWithFallback: mocks.runKeywordCheckWithFallback };
});
vi.mock("../rank-check/runner", async () => {
  const actual =
    await vi.importActual<typeof import("../rank-check/runner")>("../rank-check/runner");
  return { ...actual, persistFailedRankCheck: mocks.persistFailedRankCheck };
});
vi.mock("./rank-check-ops", () => ({
  notifyDeferredRankCheckOps: mocks.notifyDeferredRankCheckOps,
  notifyFailedRankCheckOps: mocks.notifyFailedRankCheckOps,
}));

function runningInput(
  overrides: Partial<Parameters<typeof createRunningRankCheckActivity>[0]> = {},
) {
  definitionActivityContextFixture(overrides.workflowRunId ?? "run_manual_1");
  return {
    keywordId: "keyword_1",
    scheduleId: null,
    scheduledAt: null,
    trigger: "manual" as const,
    workflowRunId: "run_manual_1",
    ...overrides,
  };
}

describe("rank-check activities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$queryRawUnsafe.mockImplementation(adoptedTimestampQuery);
    mocks.nativeCosts.mockResolvedValue(undefined);
    mocks.prisma.$executeRaw.mockResolvedValue(1);
    definitionActivityContextFixture();
    mocks.prisma.$queryRaw.mockImplementation(definitionClaimQueryFixture());
    mocks.prisma.project.findUnique.mockResolvedValue({ ownerId: "owner_1" });
    mocks.currentBudgets.mockResolvedValue([]);
    mocks.prisma.$transaction.mockImplementation((callback) => callback(mocks.prisma));
    mocks.loadProviderRateContext.mockResolvedValue({ entries: [], manualAmountCents: null });
    mocks.prisma.auditLog.create.mockResolvedValue({ id: "audit_1" });
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      costPerCheckCents: 0,
      credentialSource: "own",
      provider: "serpapi",
      id: "connection_1",
      projectId: "project_1",
    });
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      archivedAt: null,
      locationId: "location_1",
      project: { defaults: null },
      projectId: "project_1",
      publicId: "kw_a00000000000000000000000",
      schedule: null,
    });
    mocks.prisma.keyword.findMany.mockResolvedValue([]);
    mocks.resolveExpectedUrlForKeyword.mockResolvedValue({ source: null, url: null });
    mocks.prisma.projectMarket.findMany.mockResolvedValue([{ locationId: "location_1" }]);
    mocks.prisma.rankCheck.findFirst.mockResolvedValue(null);
    mocks.prisma.rankCheck.findUnique.mockResolvedValue(null);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 0 });
    mocks.prisma.rankCheckRun.create.mockResolvedValue({ id: "run_wrapped_1" });
    mocks.prisma.rankCheckRunItem.findUnique.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("prices a running check from its actual keyword request", async () => {
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      id: "connection_1",
      projectId: "project_1",
      provider: "dataforseo",
      credentialSource: "own",
      credentialsEncrypted: "encrypted",
    });
    const keyword = await mocks.prisma.keyword.findUnique();
    mocks.prisma.keyword.findUnique.mockResolvedValue({ ...keyword, text: "site:example.com" });
    mocks.nativeCosts.mockResolvedValue([1]);
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "check_1",
      publicId: "check_a00000000000000000000000",
    });
    await createRunningRankCheckActivity(runningInput({ depth: 10 }));
    // The native quote is one read. A DataForSEO running check stores the two-read maximum.
    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ estimatedCostCents: 2 }) }),
    );
    expect(mocks.nativeCosts).toHaveBeenCalledWith(
      mocks.prisma,
      expect.objectContaining({ id: "connection_1" }),
      [{ keyword: "site:example.com", depth: 10 }],
    );
  });

  it("does not start a running check with an unknown own-key quote", async () => {
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      id: "connection_1",
      projectId: "project_1",
      provider: "dataforseo",
      credentialSource: "own",
      credentialsEncrypted: "encrypted",
    });
    mocks.nativeCosts.mockResolvedValue([null]);
    await expect(createRunningRankCheckActivity(runningInput({ depth: 10 }))).rejects.toThrow(
      "no confirmed monetary estimate",
    );
    expect(mocks.prisma.rankCheck.create).not.toHaveBeenCalled();
  });

  it.each([
    ["cutover", "legacy", false],
    ["cutover", "dispatcher", false],
    ["dispatcher", "legacy", false],
    ["dispatcher", "dispatcher", true],
  ] as const)("authorizes %s mode for %s automatic work: %s", (mode, source, allowed) => {
    vi.stubEnv("RANK_CHECK_SCHEDULER_MODE", mode);
    expect(
      authorizeRankCheckExecutionActivity({
        keywordId: "keyword_1",
        scheduleId: `source-${source}`,
        source,
      }),
    ).toMatchObject({ allowed, mode, source });
  });

  it.each(["cutover", "dispatcher"] as const)("keeps manual checks available in %s", (mode) => {
    vi.stubEnv("RANK_CHECK_SCHEDULER_MODE", mode);
    expect(
      authorizeRankCheckExecutionActivity({
        keywordId: "keyword_1",
        scheduleId: null,
        source: "manual",
      }),
    ).toEqual({ allowed: true, mode, reason: null, source: "manual" });
  });

  it("creates a running rank-check row when no row id is supplied", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T06:00:00.000Z"));
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_running_1",
      publicId: "check_a00000000000000000000000",
    });
    mocks.loadProviderRateContext.mockResolvedValue({ entries: [], manualAmountCents: 0.75 });
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      costPerCheckCents: 0.75,
      provider: "serpapi",
    });

    await expect(
      createRunningRankCheckActivity(runningInput({ providerId: "serpapi" })),
    ).resolves.toEqual({ keywordId: "keyword_1", rankCheckId: "rank_running_1" });

    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        checkedAt: new Date("2026-01-01T06:00:00.000Z"),
        estimatedCostCents: 0.75,
        keywordId: "keyword_1",
        provider: "serpapi",
        scheduleId: null,
        scheduledAt: null,
        startedAt: new Date("2026-01-01T06:00:00.000Z"),
        status: "running",
        trigger: "manual",
        workflowRunId: "run_manual_1",
      }),
      select: { id: true, publicId: true },
    });
    expect(mocks.publishOperationChanged).toHaveBeenCalledWith({ projectId: "project_1" });
  });

  it("reserves the runtime chain head by priority", async () => {
    mocks.loadProviderRateContext.mockResolvedValue({ entries: [], manualAmountCents: 0.25 });
    const connections = [
      {
        costPerCheckCents: 0.25,
        priority: 0,
        projectId: "project_1",
        provider: "serpapi",
      },
      {
        costPerCheckCents: 0.75,
        priority: 100,
        projectId: "project_1",
        provider: "dataforseo",
      },
    ];
    mocks.prisma.providerConnection.findFirst.mockImplementation(({ orderBy }) => {
      const ordered = [...connections].sort((left, right) => {
        for (const clause of orderBy) {
          const [field, direction] = Object.entries(clause)[0] as [
            keyof (typeof connections)[number],
            "asc" | "desc",
          ];
          const leftValue = left[field];
          const rightValue = right[field];
          if (leftValue === rightValue) continue;
          const comparison = leftValue < rightValue ? -1 : 1;
          return direction === "asc" ? comparison : -comparison;
        }
        return 0;
      });
      return Promise.resolve(ordered[0]);
    });
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_running_1",
      publicId: "check_a00000000000000000000000",
    });

    await createRunningRankCheckActivity(runningInput());

    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ estimatedCostCents: 0.25 }),
      select: { id: true, publicId: true },
    });
  });

  it.each([
    [{ project: { defaults: { serpDepth: 100 } }, schedule: { serpDepth: 10 } }, undefined, 1],
    [{ project: { defaults: { serpDepth: 100 } }, schedule: null }, undefined, 10],
    [{ project: { defaults: { serpDepth: 100 } }, schedule: { serpDepth: 10 } }, 20, 2],
    [
      {
        project: { defaults: { serpDepth: 20 } },
        checkSchedule: { serpDepth: null },
        schedule: { serpDepth: 10 },
      },
      undefined,
      2,
    ],
    [
      {
        project: { defaults: { serpDepth: 20 } },
        checkSchedule: { serpDepth: 50 },
        schedule: { serpDepth: 10 },
      },
      undefined,
      5,
    ],
    [
      {
        project: { defaults: { serpDepth: 20 } },
        checkSchedule: { serpDepth: 50 },
        schedule: { serpDepth: 10 },
      },
      100,
      10,
    ],
  ] as const)("reserves the depth-aware SerpApi estimate", async (keyword, depth, expected) => {
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_running_1",
      publicId: "check_a00000000000000000000000",
    });
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      costPerCheckCents: null,
      projectId: "project_1",
      provider: "serpapi",
    });
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      ...keyword,
      projectId: "project_1",
      text: "plain",
      publicId: "kw_a00000000000000000000000",
    });

    await createRunningRankCheckActivity(runningInput({ depth, providerId: "serpapi" }));

    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ estimatedCostCents: expected }),
      select: { id: true, publicId: true },
    });
    expect(mocks.prisma.providerConnection.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          credentialSource: true,
          credentialsEncrypted: true,
          id: true,
          projectId: true,
          provider: true,
        },
      }),
    );
    expect(mocks.prisma.keyword.findUnique).toHaveBeenCalledWith({
      select: {
        text: true,
        projectId: true,
        publicId: true,
        project: {
          select: {
            defaults: { select: { serpDepth: true } },
            restoreAlteredSerpResults: true,
          },
        },
        checkSchedule: { select: { serpDepth: true } },
        schedule: { select: { serpDepth: true } },
      },
      where: { id: "keyword_1" },
    });
  });

  it("reserves the measured rank-check rate used by execution", async () => {
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_running_1",
      publicId: "check_a00000000000000000000000",
    });
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      costPerCheckCents: null,
      id: "connection_serpapi",
      projectId: "project_1",
      provider: "serpapi",
    });
    mocks.loadProviderRateContext.mockResolvedValue({
      entries: [0.5, 0.75, 0.75, 0.9, 1].map((costCents) => ({
        cached: false,
        costCents,
        createdAt: new Date("2026-07-27T00:00:00.000Z"),
        failed: false,
      })),
      manualAmountCents: null,
    });

    await createRunningRankCheckActivity(runningInput({ providerId: "serpapi" }));

    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ estimatedCostCents: 0.75 }),
      select: { id: true, publicId: true },
    });
  });

  it("persists scheduled workflow identity and timing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T06:00:05.000Z"));
    const scheduledAt = new Date("2026-01-01T06:00:00.000Z");
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_running_1",
      publicId: "check_a00000000000000000000000",
    });

    await createRunningRankCheckActivity(
      runningInput({
        scheduleId: "rank-check-keyword_1",
        scheduledAt,
        trigger: "scheduled",
        workflowRunId: "run_scheduled_1",
      }),
    );

    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        scheduleId: "rank-check-keyword_1",
        scheduledAt,
        startedAt: new Date("2026-01-01T06:00:05.000Z"),
        trigger: "scheduled",
        workflowRunId: "run_scheduled_1",
      }),
      select: { id: true, publicId: true },
    });
    const namespace = meteringNamespace();
    expect(mocks.currentBudgets).toHaveBeenCalledWith(
      expect.anything(),
      namespace,
      [
        { kind: "group", namespace, group: "project_1" },
        { kind: "principal", namespace, principal: "owner_1" },
        { kind: "connection", namespace, connection: "connection_1" },
        { kind: "tag", namespace, tag: ownAllocationTag("serpapi", "connection_1") },
        { kind: "tag", namespace, tag: projectFundingTag("byok", "project_1") },
      ],
      "app",
    );
  });

  it.each(["project", "connection"] as const)(
    "rejects a scheduled wrap when its Store %s budget is exhausted",
    async (scope) => {
      mocks.currentBudgets.mockResolvedValue([
        {
          id: `${scope}:monthly`,
          version: 1,
          scope:
            scope === "project"
              ? { kind: "group", namespace: "default", group: "project_1" }
              : { kind: "connection", namespace: "default", connection: "connection_1" },
          surface: "app",
          unit: "budget_cents",
          limit: { value: 0n, scale: 0, unit: "budget_cents" },
          window: { kind: "calendar_month", timezone: "UTC" },
          onExceed: "block",
        },
      ]);
      mocks.prisma.rankCheck.create.mockResolvedValue({
        id: "rank_legacy_1",
        publicId: "check_a00000000000000000000000",
      });
      mocks.prisma.providerConnection.findFirst.mockResolvedValue({
        id: "connection_1",
        projectId: "project_1",
        provider: "serpapi",
        credentialSource: "own",
        costPerCheckCents: 1,
      });

      await expect(
        createRunningRankCheckActivity(
          runningInput({ scheduleId: "rank-check-keyword_1", trigger: "scheduled" }),
        ),
      ).rejects.toMatchObject({
        code: scope === "project" ? "budget_exhausted" : "provider_allocation_exhausted",
      });
      expect(mocks.prisma.rankCheckRun.create).not.toHaveBeenCalled();
      expect(mocks.prisma.rankCheck.update).not.toHaveBeenCalled();
      expect(mocks.prisma.auditLog.create).not.toHaveBeenCalled();
    },
  );

  it("wraps a legacy fire once and reuses its linked rank check on replay", async () => {
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_legacy_1",
      publicId: "check_a00000000000000000000000",
    });
    mocks.prisma.rankCheck.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "rank_legacy_1", runId: "run_wrapped_1" });
    const input = runningInput({
      scheduleId: "rank-check-keyword_1",
      trigger: "scheduled",
      workflowRunId: "temporal_run_1",
    });

    await expect(createRunningRankCheckActivity(input)).resolves.toMatchObject({
      rankCheckId: "rank_legacy_1",
    });
    await expect(createRunningRankCheckActivity(input)).resolves.toMatchObject({
      rankCheckId: "rank_legacy_1",
    });

    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledOnce();
    expect(mocks.prisma.rankCheckRun.create).toHaveBeenCalledOnce();
    expect(mocks.currentBudgets).toHaveBeenCalledOnce();
    expect(mocks.prisma.rankCheckRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        items: {
          create: expect.objectContaining({
            keywordId: "keyword_1",
            rankCheckId: "rank_legacy_1",
            status: "running",
          }),
        },
        selectionKind: "legacy_schedule",
        selectionSpec: {
          kind: "legacy_schedule",
          keywordId: "kw_a00000000000000000000000",
          v: 1,
          providerConnectionId: "connection_1",
          providerAllocationQuantity: 10,
        },
        status: "running",
      }),
      select: { id: true },
    });
    expect(mocks.prisma.rankCheck.update).toHaveBeenCalledWith({
      data: { runId: "run_wrapped_1" },
      where: { id: "rank_legacy_1" },
    });
  });

  it("claims an existing pre-created running row", async () => {
    mocks.prisma.rankCheck.update.mockResolvedValue({
      id: "rank_existing_1",
      publicId: "check_a00000000000000000000000",
    });

    await createRunningRankCheckActivity(
      runningInput({
        providerId: "serpapi",
        rankCheckId: "rank_existing_1",
      }),
    );

    expect(mocks.prisma.rankCheck.create).not.toHaveBeenCalled();
    expect(mocks.prisma.rankCheck.update).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: "running" }),
      select: { id: true, publicId: true },
      where: { id: "rank_existing_1" },
    });
  });

  it("returns the linked rank check without creating again on activity replay", async () => {
    const item = {
      keywordId: "keyword_1",
      rankCheck: { workflowRunId: "run_manual_1" },
      rankCheckId: null as string | null,
      run: { projectId: "project_1" },
      runId: "run_1",
      status: "queued",
    };
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_running_1",
      publicId: "check_a00000000000000000000000",
    });
    mocks.prisma.rankCheckRunItem.findUnique.mockImplementation(async () => item);
    mocks.prisma.rankCheckRunItem.updateMany.mockImplementation(async ({ data, where }) => {
      if (item.status !== where.status) return { count: 0 };
      item.rankCheckId = data.rankCheckId;
      item.status = data.status;
      return { count: 1 };
    });
    mocks.prisma.rankCheckRun.updateMany.mockResolvedValue({ count: 1 });
    const input = runningInput({ runItemId: "item_1" });

    await expect(createRunningRankCheckActivity(input)).resolves.toEqual({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
    });
    await expect(createRunningRankCheckActivity(input)).resolves.toEqual({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
    });

    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledOnce();
    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ runId: "run_1" }),
      select: { id: true, publicId: true },
    });
    expect(mocks.prisma.rankCheckRunItem.updateMany).toHaveBeenCalledOnce();
  });

  it("rejects a run item owned by another keyword before writing a rank check", async () => {
    const item = {
      keywordId: "keyword_2",
      rankCheckId: null,
      runId: "run_1",
      status: "queued",
    };
    mocks.prisma.rankCheckRunItem.findUnique.mockResolvedValue(item);

    await expect(
      createRunningRankCheckActivity(runningInput({ runItemId: "item_1" })),
    ).rejects.toMatchObject({
      nonRetryable: true,
      type: "rank_check_run_item_keyword_mismatch",
    });

    expect(mocks.prisma.rankCheck.create).not.toHaveBeenCalled();
    expect(mocks.prisma.rankCheck.update).not.toHaveBeenCalled();
    expect(mocks.prisma.rankCheckRunItem.updateMany).not.toHaveBeenCalled();
    expect(item).toEqual({
      keywordId: "keyword_2",
      rankCheckId: null,
      runId: "run_1",
      status: "queued",
    });
  });

  it("audits the running transition in the same transaction", async () => {
    const tx = {
      $queryRawUnsafe: adoptedTimestampQuery,
      $queryRaw: vi.fn(),
      keyword: mocks.prisma.keyword,
      providerConnection: mocks.prisma.providerConnection,
      auditLog: { create: vi.fn(() => Promise.resolve({ id: "audit_1" })) },
      rankCheck: {
        create: vi.fn(({ data }) =>
          Promise.resolve({
            id: "rank_running_1",
            publicId: "check_a00000000000000000000000",
            ...data,
          }),
        ),
        update: vi.fn(),
      },
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));
    mocks.loadProviderRateContext.mockResolvedValue({ entries: [], manualAmountCents: 0.75 });
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      costPerCheckCents: 0.75,
      provider: "serpapi",
    });
    mocks.prisma.rankCheck.create.mockResolvedValue({
      id: "rank_running_1",
      publicId: "check_a00000000000000000000000",
    });

    await createRunningRankCheckActivity(runningInput({ providerId: "serpapi" }));

    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.rankCheck.create).not.toHaveBeenCalled();
    expect(tx.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        estimatedCostCents: 0.75,
        provider: "serpapi",
        status: "running",
      }),
      select: { id: true, publicId: true },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "rank_check.running",
          actorId: null,
          targetId: expect.stringMatching(/^check_[a-z][a-z0-9]{23}$/),
          targetType: "rank_check",
        }),
      }),
    );
  });

  it("marks a deferred row finished and audits the transition in the same transaction", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T06:01:00.000Z"));
    const estimatedCostCents = { toString: () => "0.75" };
    const tx = {
      $queryRawUnsafe: adoptedTimestampQuery,
      $queryRaw: vi.fn(),
      auditLog: { create: vi.fn(() => Promise.resolve({ id: "audit_1" })) },
      rankCheck: {
        findUniqueOrThrow: vi.fn(() =>
          Promise.resolve({
            estimatedCostCents,
            id: "rank_running_1",
            keyword: {
              id: "keyword_1",
              projectId: "project_1",
              publicId: "kw_a00000000000000000000000",
              text: "rank tracker",
            },
            provider: "serpapi",
            publicId: "check_a00000000000000000000000",
            scheduledAt: new Date("2026-01-01T06:00:00.000Z"),
            startedAt: new Date("2026-01-01T06:00:05.000Z"),
          }),
        ),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      rankCheckRun: { update: vi.fn() },
      rankCheckRunItem: { findUnique: vi.fn(async () => null), updateMany: vi.fn() },
    };
    mocks.prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      discardRankCheckActivity({ rankCheckId: "rank_running_1", reason: "rate limited" }),
    ).resolves.toEqual({ rankCheckId: "rank_running_1" });

    expect(tx.rankCheck.updateMany).toHaveBeenCalledWith({
      data: {
        attemptCount: 0,
        deferredReason: "rate_limited",
        degradedToCountry: false,
        comparisonAllowed: false,
        terminalPersistedAt: expect.any(Date),
        finishedAt: new Date("2026-01-01T06:01:00.000Z"),
        normalizationVersion: null,
        status: "deferred",
        viaFallback: false,
      },
      where: { id: "rank_running_1", status: "running" },
    });
    expect(mocks.publishOperationChanged).toHaveBeenCalledWith({ projectId: "project_1" });
    expect(tx.rankCheck.findUniqueOrThrow).toHaveBeenCalledWith({
      select: {
        estimatedCostCents: true,
        id: true,
        publicId: true,
        keyword: { select: { id: true, projectId: true, publicId: true, text: true } },
        provider: true,
        scheduledAt: true,
        startedAt: true,
      },
      where: { id: "rank_running_1" },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "rank_check.deferred",
          actorId: null,
          after: {
            estimatedCostCents: 0.75,
            keywordId: "kw_a00000000000000000000000",
            provider: "serpapi",
            reason: "rate limited",
            status: "deferred",
          },
          projectId: "project_1",
          targetId: "check_a00000000000000000000000",
          targetType: "rank_check",
        }),
      }),
    );
    expect(mocks.notifyDeferredRankCheckOps).toHaveBeenCalledWith({
      keywordId: "keyword_1",
      keywordText: "rank tracker",
      projectId: "project_1",
      provider: "serpapi",
      reason: "rate limited",
      scheduledAt: new Date("2026-01-01T06:00:00.000Z"),
      startedAt: new Date("2026-01-01T06:00:05.000Z"),
    });
  });

  it("does not let a discard replay overwrite a completed check", async () => {
    const item = { status: "completed" };
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 0 });
    mocks.prisma.rankCheckRunItem.updateMany.mockImplementation(async ({ data }) => {
      item.status = data.status;
      return { count: 1 };
    });

    await expect(
      discardRankCheckActivity({ rankCheckId: "rank_completed_1", reason: "late retry" }),
    ).resolves.toEqual({ rankCheckId: "rank_completed_1" });

    expect(mocks.prisma.rankCheck.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(mocks.prisma.rankCheckRunItem.updateMany).not.toHaveBeenCalled();
    expect(mocks.notifyDeferredRankCheckOps).not.toHaveBeenCalled();
    expect(item.status).toBe("completed");
  });

  it("retains admitted failure domain and depth instead of changed current settings", async () => {
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      id: "keyword_1",
      projectId: "project_1",
      publicId: "kw_a00000000000000000000000",
      text: "changed query",
      project: { domain: "example.org", defaults: { serpDepth: 50 } },
      rankChecks: [{ position: 8 }],
      schedule: null,
    });
    const source = admittedDefinitionSourceFixture("project_1", "keyword_1");
    source.target.text = "admitted query";
    source.target.domain = "example.com";
    mocks.prisma.$queryRaw.mockResolvedValueOnce([{ intent: { version: 1, depth: 20, source } }]);
    mocks.persistFailedRankCheck.mockResolvedValue({
      id: "rank_running_1",
      provider: "primary",
      attempts: [],
    });
    await failRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      message: "Provider failed",
    });
    expect(mocks.persistFailedRankCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        keywordText: "admitted query",
        projectDomain: "example.com",
        requestedDepth: 20,
        previousPosition: null,
      }),
    );
  });

  it("fails an uncaptured running row without inventing original measurement context", async () => {
    const fullChainMessage = "All SERP providers failed: primary (Payment Required)";
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      id: "keyword_1",
      project: { defaults: { serpDepth: 50 }, domain: "example.com" },
      projectId: "project_1",
      publicId: "kw_a00000000000000000000000",
      rankChecks: [{ position: 8 }],
      schedule: { serpDepth: 20 },
      text: "rank tracker",
    });
    mocks.prisma.rankCheck.findUnique.mockResolvedValue({
      attempts: [{ message: "Payment Required", provider: "primary" }],
      errorCode: "provider_billing",
    });
    mocks.persistFailedRankCheck.mockResolvedValue({
      attempts: [{ message: "Payment Required", provider: "primary" }],
      id: "rank_running_1",
      provider: "primary",
      scheduledAt: new Date("2026-01-01T06:00:00.000Z"),
      startedAt: new Date("2026-01-01T06:00:05.000Z"),
    });

    await failRankCheckActivity({
      keywordId: "keyword_1",
      message: fullChainMessage,
      rankCheckId: "rank_running_1",
    });

    expect(mocks.prisma.keyword.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          rankChecks: expect.objectContaining({ where: { status: "completed" } }),
        }),
      }),
    );
    expect(mocks.prisma.rankCheck.findUnique).toHaveBeenCalledWith({
      select: { attempts: true, errorCode: true },
      where: { id: "rank_running_1" },
    });
    expect(mocks.persistFailedRankCheck).toHaveBeenCalledWith({
      error: fullChainMessage,
      errorCode: "provider_billing",
      attempts: [{ message: "Payment Required", provider: "primary" }],
      existingRankCheckId: "rank_running_1",
      expectedUrlAtCheck: null,
      keywordId: "keyword_1",
      keywordPublicId: "kw_a00000000000000000000000",
      keywordText: "rank tracker",
      previousPosition: null,
      projectDomain: "",
      projectId: "project_1",
      provider: "primary",
      requestedDepth: undefined,
    });
    expect(mocks.notifyFailedRankCheckOps).toHaveBeenCalledWith({
      keywordId: "keyword_1",
      keywordText: "rank tracker",
      projectId: "project_1",
      provider: "primary",
      providerAttemptCount: 1,
      scheduledAt: new Date("2026-01-01T06:00:00.000Z"),
      startedAt: new Date("2026-01-01T06:00:05.000Z"),
    });
    expect(mocks.notifyFailedRankCheckOps).toHaveBeenCalledTimes(1);
  });

  it("marks the running row failed through shared failure persistence", async () => {
    const fullChainMessage = "All SERP providers failed: primary (Payment Required)";
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      id: "keyword_1",
      project: { defaults: { serpDepth: 50 }, domain: "example.com" },
      projectId: "project_1",
      publicId: "kw_a00000000000000000000000",
      rankChecks: [{ position: 8 }],
      schedule: { serpDepth: 20 },
      text: "rank tracker",
    });
    mocks.prisma.rankCheck.findUnique.mockResolvedValue({
      attempts: [{ message: "Payment Required", provider: "primary" }],
      errorCode: "provider_billing",
    });
    mocks.persistFailedRankCheck.mockResolvedValue({
      attempts: [{ message: "Payment Required", provider: "primary" }],
      id: "rank_running_1",
      provider: "primary",
      scheduledAt: new Date("2026-01-01T06:00:00.000Z"),
      startedAt: new Date("2026-01-01T06:00:05.000Z"),
    });

    const admitted = admittedDefinitionSourceFixture("project_1", "keyword_1");
    admitted.target.text = "rank tracker";
    admitted.target.domain = "example.com";
    admitted.target.targetUrl = null;
    mocks.prisma.$queryRaw.mockResolvedValueOnce([
      { intent: { version: 1, depth: 20, source: admitted } },
    ]);

    await failRankCheckActivity({
      keywordId: "keyword_1",
      message: fullChainMessage,
      rankCheckId: "rank_running_1",
    });

    expect(mocks.prisma.keyword.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          rankChecks: expect.objectContaining({ where: { status: "completed" } }),
        }),
      }),
    );
    expect(mocks.prisma.rankCheck.findUnique).toHaveBeenCalledWith({
      select: { attempts: true, errorCode: true },
      where: { id: "rank_running_1" },
    });
    expect(mocks.persistFailedRankCheck).toHaveBeenCalledWith({
      error: fullChainMessage,
      errorCode: "provider_billing",
      attempts: [{ message: "Payment Required", provider: "primary" }],
      existingRankCheckId: "rank_running_1",
      expectedUrlAtCheck: null,
      keywordId: "keyword_1",
      keywordPublicId: "kw_a00000000000000000000000",
      keywordText: "rank tracker",
      previousPosition: null,
      projectDomain: "example.com",
      projectId: "project_1",
      provider: "primary",
      requestedDepth: 20,
    });
    expect(mocks.notifyFailedRankCheckOps).toHaveBeenCalledWith({
      keywordId: "keyword_1",
      keywordText: "rank tracker",
      projectId: "project_1",
      provider: "primary",
      providerAttemptCount: 1,
      scheduledAt: new Date("2026-01-01T06:00:00.000Z"),
      startedAt: new Date("2026-01-01T06:00:05.000Z"),
    });
    expect(mocks.notifyFailedRankCheckOps).toHaveBeenCalledTimes(1);
  });

  it("treats a stale-sweep closed row as an already-terminal failure", async () => {
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      id: "keyword_1",
      project: { defaults: null, domain: "example.com" },
      projectId: "project_1",
      publicId: "kw_a00000000000000000000000",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });
    mocks.persistFailedRankCheck.mockRejectedValue(new RankCheckClosedBeforePersistenceError());

    await expect(
      failRankCheckActivity({
        keywordId: "keyword_1",
        message: "provider failed",
        rankCheckId: "rank_stale_1",
      }),
    ).resolves.toEqual({ rankCheckId: "rank_stale_1" });

    expect(mocks.notifyFailedRankCheckOps).not.toHaveBeenCalled();
  });

  it("threads the running row id into the rank-check runner", async () => {
    mocks.runKeywordCheckWithFallback.mockResolvedValue({
      attempts: [],
      provider: "serpapi",
      rankCheck: {
        checkedAt: new Date("2026-01-01T06:00:00.000Z"),
        costCents: 0.1,
        id: "rank_running_1",
        keywordId: "keyword_1",
        position: 3,
        rankingUrl: "https://example.com/rank",
      },
    });

    await expect(
      runRankCheckActivity({
        depth: 20,
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).resolves.toMatchObject({ rankCheckId: "rank_running_1", position: 3 });

    expect(mocks.runKeywordCheckWithFallback).toHaveBeenCalledWith({
      definitionPermit: expect.objectContaining({
        rankCheckId: "rank_running_1",
        workflowId: "rank-check-keyword_1",
        workflowRunId: "run_manual_1",
      }),
      credential: undefined,
      depth: 20,
      keywordId: "keyword_1",
      providerId: undefined,
      rankCheckId: "rank_running_1",
      source: "app",
      trigger: "manual",
      deadlineAtMs: expect.any(Number),
      signal: expect.any(AbortSignal),
    });
    expect(() =>
      assertDefinitionExecutionPermit(
        mocks.runKeywordCheckWithFallback.mock.calls[0][0].definitionPermit,
      ),
    ).not.toThrow();
  });

  it("keeps a run item's stored origin when the worker executes it", async () => {
    vi.stubEnv("RANK_CHECK_SCHEDULER_MODE", "dispatcher");
    mocks.prisma.rankCheckRunItem.findUnique.mockResolvedValueOnce({
      run: {
        credentialId: "client-1",
        credentialKind: "oauth_client",
        source: "mcp",
        trigger: "manual",
      },
    });
    mocks.runKeywordCheckWithFallback.mockResolvedValue({
      attempts: [],
      provider: "serpapi",
      rankCheck: {
        checkedAt: new Date("2026-01-01T06:00:00.000Z"),
        costCents: 0.1,
        id: "rank_running_1",
        keywordId: "keyword_1",
        position: 3,
        rankingUrl: null,
      },
    });

    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        runItemId: "item_1",
        source: "dispatcher",
      }),
    ).resolves.toMatchObject({ rankCheckId: "rank_running_1" });

    expect(mocks.runKeywordCheckWithFallback).toHaveBeenCalledWith(
      expect.objectContaining({
        credential: { id: "client-1", kind: "oauth_client" },
        source: "mcp",
        trigger: "manual",
      }),
    );
  });

  it("attributes dispatcher work without a run item to the app surface as scheduled", async () => {
    vi.stubEnv("RANK_CHECK_SCHEDULER_MODE", "dispatcher");
    mocks.runKeywordCheckWithFallback.mockResolvedValue({
      attempts: [],
      provider: "serpapi",
      rankCheck: {
        checkedAt: new Date("2026-01-01T06:00:00.000Z"),
        costCents: 0.1,
        id: "rank_running_1",
        keywordId: "keyword_1",
        position: 3,
        rankingUrl: null,
      },
    });

    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "dispatcher",
      }),
    ).resolves.toMatchObject({ rankCheckId: "rank_running_1" });

    expect(mocks.runKeywordCheckWithFallback).toHaveBeenCalledWith(
      expect.objectContaining({ source: "app", trigger: "scheduled" }),
    );
  });

  it("refuses late legacy work before any provider call", async () => {
    mocks.prisma.rankCheckRunItem.findUnique.mockResolvedValue({
      run: { credentialId: null, credentialKind: null, source: "worker", trigger: "scheduled" },
    });
    mocks.runKeywordCheckWithFallback.mockResolvedValue({
      attempts: [],
      provider: "serpapi",
      rankCheck: {
        checkedAt: new Date("2026-01-01T06:00:00.000Z"),
        costCents: 0.1,
        id: "rank_running_1",
        keywordId: "keyword_1",
        position: 3,
        rankingUrl: null,
      },
    });

    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        runItemId: "item_1",
        source: "legacy",
      }),
    ).rejects.toMatchObject({ nonRetryable: true });

    expect(mocks.runKeywordCheckWithFallback).not.toHaveBeenCalled();
  });

  it("rechecks automatic mode before provider execution on a late activity retry", async () => {
    vi.stubEnv("RANK_CHECK_SCHEDULER_MODE", "cutover");

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "dispatcher",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: AUTOMATIC_EXECUTION_DISABLED_FAILURE,
    });
    expect(mocks.runKeywordCheckWithFallback).not.toHaveBeenCalled();
  });

  it("maps provider rate limits to a non-retryable Temporal failure", async () => {
    mocks.runKeywordCheckWithFallback.mockRejectedValue(
      new ProviderRateLimitedError("serpapi", { message: "rate limited" }),
    );

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: PROVIDER_RATE_LIMITED_FAILURE,
    });
  });

  it("does not automatically replay provider usage with unconfirmed billing", async () => {
    mocks.runKeywordCheckWithFallback.mockRejectedValue(
      new ProviderUsagePersistenceError({
        phase: "request",
        cause: new DOMException("private-token", "AbortError"),
      }),
    );
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      type: "provider_usage_unconfirmed",
      details: [expect.objectContaining({ phase: "request" })],
      cause: expect.objectContaining({ name: "ProviderUsageFailureCause" }),
    });
  });

  it("maps exhausted budgets to a non-retryable Temporal failure", async () => {
    mocks.runKeywordCheckWithFallback.mockRejectedValue(
      new BudgetExhaustedError({ capCents: 1, projectId: "project_1", spentCents: 1 }),
    );

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: BUDGET_EXHAUSTED_FAILURE,
    });
  });

  it("records a Live unresolved redirect failure under its stable code and stops retries", async () => {
    const { RankCheckRunnerError } = await import("../rank-check/runner-error");
    const { UnresolvedRedirectError } = await import("../providers/serp/unresolved-redirect-error");
    mocks.runKeywordCheckWithFallback.mockRejectedValue(
      new RankCheckRunnerError("provider_failed", "Provider redirects could not be resolved.", {
        cause: new UnresolvedRedirectError(0.2),
        chargedCents: 0.2,
      }),
    );

    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({ nonRetryable: true, type: "provider_unresolved_redirects" });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      where: { id: "rank_running_1", status: "running" },
      data: { errorCode: "provider_unresolved_redirects" },
    });
  });

  it("records incomplete organic coverage under its stable code and stops retries", async () => {
    const { RankCheckRunnerError } = await import("../rank-check/runner-error");
    const { OrganicCoverageError } = await import("../providers/serp/organic-coverage-error");
    const cause = new OrganicCoverageError("19/20");
    mocks.runKeywordCheckWithFallback.mockRejectedValue(
      new RankCheckRunnerError("provider_failed", cause.message, { cause, chargedCents: 0 }),
    );
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({ nonRetryable: true, type: "organic_depth_not_covered" });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      where: { id: "rank_running_1", status: "running" },
      data: { errorCode: "organic_depth_not_covered" },
    });
  });

  it("maps a missing project domain to a non-retryable Temporal failure", async () => {
    mocks.runKeywordCheckWithFallback.mockRejectedValue(new ProjectDomainRequiredError());

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      message: PROJECT_DOMAIN_REQUIRED_MESSAGE,
      nonRetryable: true,
      type: PROJECT_DOMAIN_REQUIRED_FAILURE,
    });
  });

  it("maps project read-only errors to a non-retryable Temporal failure", async () => {
    mocks.runKeywordCheckWithFallback.mockRejectedValue(new ProjectReadOnlyError("project_1"));

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: PROJECT_READ_ONLY_FAILURE,
    });
  });

  it.each([
    ["account_blocked", "provider_account_blocked"],
    ["accounting_review", "usage_unconfirmed"],
  ] as const)("persists and defers a chain of %s refusals", async (reason, code) => {
    const chain = new ProviderChainError([
      {
        provider: "primary",
        message: "Not sent",
        reason: "account_blocked",
        recoveryReason: reason,
      },
      {
        provider: "secondary",
        message: "Not sent",
        reason: "account_blocked",
        recoveryReason: reason,
      },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chain);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({ type: code, message: code, nonRetryable: true });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      data: {
        attempts: [
          { provider: "primary", message: "Not sent", reason: "account_blocked" },
          { provider: "secondary", message: "Not sent", reason: "account_blocked" },
        ],
        errorCode: null,
      },
      where: { id: "rank_running_1", status: "running" },
    });
  });

  it("finishes a refusal followed by a real provider failure without retrying paid work", async () => {
    const chain = new ProviderChainError([
      {
        provider: "primary",
        message: "provider_account_blocked",
        reason: "account_blocked",
        recoveryReason: "account_blocked",
      },
      {
        provider: "secondary",
        message: "Provider rejected the request",
        reason: "provider_failed",
        code: "provider_transient",
      },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chain);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({ type: "provider_chain_failed", nonRetryable: true });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      data: {
        attempts: [
          { provider: "primary", message: "provider_account_blocked", reason: "account_blocked" },
          {
            provider: "secondary",
            message: "Provider rejected the request",
            reason: "provider_failed",
          },
        ],
        errorCode: "provider_transient",
      },
      where: { id: "rank_running_1", status: "running" },
    });
  });

  it("makes provider billing failures non-retryable and stores chain metadata", async () => {
    const chainError = new ProviderChainError([
      { provider: "primary", message: "Payment Required", code: "provider_billing" },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      message: chainError.message,
      nonRetryable: true,
      type: PROVIDER_BILLING_FAILURE,
    });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      data: {
        attempts: [{ message: "Payment Required", provider: "primary" }],
        errorCode: "provider_billing",
      },
      where: { id: "rank_running_1", status: "running" },
    });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledTimes(1);
  });

  it("makes provider auth failures non-retryable", async () => {
    const chainError = new ProviderChainError([
      { provider: "primary", message: "Unauthorized", code: "provider_auth" },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: PROVIDER_AUTH_FAILURE,
    });
  });

  it("makes restricted provider accounts non-retryable", async () => {
    const chainError = new ProviderChainError([
      {
        provider: "primary",
        message: "Account access paused",
        code: "provider_account_restricted",
      },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: "provider_account_restricted",
    });
  });

  it("keeps final funding exhaustion typed for inline checks and non-retryable for schedules", async () => {
    const funding = new BudgetExhaustedError({
      projectId: "project_1",
      capCents: 0,
      spentCents: 0,
      fundingSource: "byok",
    });
    const chainError = new ProviderChainError(
      [
        { provider: "primary", message: "Temporary failure.", code: "provider_transient" },
        { provider: "secondary", message: funding.message, reason: "funding_exhausted" },
      ],
      undefined,
      funding,
    );
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({ nonRetryable: true, type: BUDGET_EXHAUSTED_FAILURE });
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_inline_1",
        inline: true,
        source: "manual",
      }),
    ).rejects.toBe(chainError);
  });

  it("makes all exhausted connection allocations non-retryable", async () => {
    const chainError = new ProviderChainError([
      {
        provider: "primary",
        message: "Provider connection monthly allocation reached.",
        reason: "allocation_exhausted",
      },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      type: BUDGET_EXHAUSTED_FAILURE,
    });
  });

  it.each([false, true])(
    "defers final credit exhaustion and preserves inline provenance (earlier failure: %s)",
    async (earlierFailure) => {
      const admission = new DeploymentAdmissionExhaustedError("balance");
      const chainError = new ProviderChainError(
        [
          ...(earlierFailure
            ? [
                {
                  provider: "serpapi",
                  message: "Temporary failure.",
                  code: "provider_transient" as const,
                },
              ]
            : []),
          { provider: "dataforseo", message: admission.message, reason: "allocation_exhausted" },
        ],
        admission,
      );
      mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
      mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });
      await expect(
        runRankCheckActivity({
          keywordId: "keyword_1",
          rankCheckId: "rank_running_1",
          source: "manual",
        }),
      ).rejects.toMatchObject({ nonRetryable: true, type: "credits_exhausted" });
      await expect(
        runRankCheckActivity({
          keywordId: "keyword_1",
          rankCheckId: "rank_inline_1",
          inline: true,
          source: "manual",
        }),
      ).rejects.toBe(chainError);
      expect(chainError.attempts).toHaveLength(earlierFailure ? 2 : 1);
    },
  );

  it("defers a weekly cap crossed after preflight at the native fence", async () => {
    const request = vi.fn();
    const cancel = vi.fn();
    mocks.runKeywordCheckWithFallback.mockImplementationOnce(() =>
      readObservedResponse({
        observer: {
          begin: async () => "attempt",
          beforeDispatch: async () => {
            throw new WeeklyRequestCapError("2026-11-12T00:00:00Z");
          },
          cancel,
          settle: vi.fn(),
        },
        request,
        measure: vi.fn(),
      }),
    );
    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_scheduled_1",
        source: "dispatcher",
      }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      type: "weekly_request_cap_reached",
    });
    expect(cancel).toHaveBeenCalledExactlyOnceWith("attempt");
    expect(request).not.toHaveBeenCalled();
  });

  it("defers a scheduled check without an own key, without retrying or spending", async () => {
    vi.stubEnv("RANK_CHECK_SCHEDULER_MODE", "dispatcher");
    const refusal = new OwnProviderKeyRequiredError({
      capability: "rank_check",
      provider: "dataforseo",
    });
    const chainError = new ProviderChainError(
      [{ provider: "dataforseo", message: refusal.message, reason: "allocation_exhausted" }],
      refusal,
    );
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });
    const failure = await runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_scheduled_1",
      source: "dispatcher",
    }).catch((error: unknown) => error);
    // The workflow treats this type as deferred: the occurrence is discarded with this message
    // and the schedule continues; nothing was dispatched.
    expect(failure).toMatchObject({ nonRetryable: true, type: "credits_exhausted" });
    expect((failure as Error).message).toContain("Connect your own DataForSEO key");
    expect(mocks.paidProvider.fetchRank).not.toHaveBeenCalled();
  });

  it("makes post-claim transient chain errors non-retryable so Temporal does not repeat claimed paid work", async () => {
    const chainError = new ProviderChainError([
      { provider: "primary", message: "timeout", code: "provider_transient" },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: "provider_transient",
    });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      data: {
        attempts: [{ message: "timeout", provider: "primary" }],
        errorCode: "provider_transient",
      },
      where: { id: "rank_running_1", status: "running" },
    });
  });

  it("makes provider validation errors non-retryable and stores provider_validation", async () => {
    const chainError = new ProviderChainError([
      { provider: "dataforseo", message: "Invalid Field", code: "provider_validation" },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      type: "provider_validation",
    });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      data: {
        attempts: [{ message: "Invalid Field", provider: "dataforseo" }],
        errorCode: "provider_validation",
      },
      where: { id: "rank_running_1", status: "running" },
    });
  });

  it("converts post-claim RankCheckRunnerError to non-retryable and persists errorCode", async () => {
    const { RankCheckRunnerError } = await import("../rank-check/runner-error");
    const { ProviderCallError } = await import("../providers/call-error");
    const runnerError = new RankCheckRunnerError("provider_failed", "Invalid Field", {
      cause: new ProviderCallError("Invalid Field", 0, "provider_validation"),
    });
    mocks.runKeywordCheckWithFallback.mockRejectedValue(runnerError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_running_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      type: "provider_failed",
    });
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      data: { errorCode: "provider_validation" },
      where: { id: "rank_running_1", status: "running" },
    });
  });

  it("propagates metadata write failure instead of swallowing it", async () => {
    const chainError = new ProviderChainError([
      { provider: "primary", message: "Payment Required", code: "provider_billing" },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockRejectedValue(new Error("connection refused"));

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toThrow("connection refused");
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledTimes(1);
  });

  it("throws a non-retryable closed failure when no running row is updated", async () => {
    const chainError = new ProviderChainError([
      { provider: "primary", message: "Payment Required", code: "provider_billing" },
    ]);
    mocks.runKeywordCheckWithFallback.mockRejectedValue(chainError);
    mocks.prisma.rankCheck.updateMany.mockResolvedValue({ count: 0 });

    const promise = runRankCheckActivity({
      keywordId: "keyword_1",
      rankCheckId: "rank_running_1",
      source: "manual",
    });

    await expect(promise).rejects.toMatchObject({
      nonRetryable: true,
      type: RANK_CHECK_CLOSED_FAILURE,
    });
  });

  it("allows only the run-item CAS winner to reach the paid provider", async () => {
    const item = {
      keywordId: "keyword_1",
      rankCheckId: null as string | null,
      run: { projectId: "project_1" },
      runId: "run_1",
      status: "queued",
    };
    let storedRankCheck: Record<string, unknown> | null = null;
    mocks.prisma.rankCheck.create.mockImplementation(async ({ data }) => {
      storedRankCheck = { ...data, id: "rank_1" };
      return { id: "rank_1", publicId: "check_a00000000000000000000000" };
    });
    mocks.prisma.rankCheck.findUnique.mockImplementation(async () => storedRankCheck);
    mocks.prisma.rankCheckRunItem.findUnique.mockImplementation(async () => ({
      ...item,
      rankCheck: storedRankCheck,
    }));
    mocks.prisma.rankCheckRunItem.updateMany.mockImplementation(async ({ data, where }) => {
      if (where.status !== item.status) return { count: 0 };
      item.rankCheckId = data.rankCheckId;
      item.status = data.status;
      return { count: 1 };
    });
    mocks.prisma.rankCheckRun.updateMany.mockResolvedValue({ count: 1 });
    mocks.paidProvider.fetchRank.mockResolvedValue({ position: 3 });
    mocks.runKeywordCheckWithFallback.mockImplementation(async ({ keywordId, rankCheckId }) => {
      await mocks.paidProvider.fetchRank({ keywordId });
      return {
        attempts: [],
        provider: "primary",
        rankCheck: {
          checkedAt: new Date("2026-09-02T08:00:00.000Z"),
          costCents: 1,
          id: rankCheckId,
          keywordId,
          position: 3,
          rankingUrl: null,
        },
      };
    });

    async function executeClaimant(workflowRunId: string) {
      const running = await createRunningRankCheckActivity(
        runningInput({ runItemId: "item_1", workflowRunId }),
      );
      return runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: running.rankCheckId,
        runItemId: "item_1",
        source: "manual",
      });
    }

    await executeClaimant("workflow_winner");
    await executeClaimant("workflow_loser").catch(() => undefined);

    expect(mocks.paidProvider.fetchRank).toHaveBeenCalledTimes(1);
  });

  it("does not repeat a paid provider call when persistence triggers an activity retry", async () => {
    mocks.paidProvider.fetchRank.mockResolvedValue({ position: 3 });
    mocks.persistProviderResult
      .mockRejectedValueOnce(new Error("database unavailable after provider success"))
      .mockResolvedValueOnce(undefined);
    mocks.runKeywordCheckWithFallback.mockImplementation(async ({ keywordId, rankCheckId }) => {
      await mocks.paidProvider.fetchRank({ keywordId });
      await mocks.persistProviderResult({ rankCheckId });
      return {
        attempts: [],
        provider: "primary",
        rankCheck: {
          checkedAt: new Date("2026-09-02T08:00:00.000Z"),
          costCents: 1,
          id: rankCheckId,
          keywordId,
          position: 3,
          rankingUrl: null,
        },
      };
    });
    mocks.prisma.$executeRaw.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    async function executeWithActivityRetry() {
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          return await runRankCheckActivity({
            keywordId: "keyword_1",
            rankCheckId: "rank_1",
            source: "manual",
          });
        } catch (error) {
          const nonRetryable = (error as { nonRetryable?: boolean }).nonRetryable === true;
          if (nonRetryable || attempt === 2) throw error;
        }
      }
    }

    await executeWithActivityRetry().catch(() => undefined);

    expect(mocks.paidProvider.fetchRank).toHaveBeenCalledTimes(1);
  });

  it("records a refused paid-call fence as send_unconfirmed without spend", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-02T08:00:00.000Z"));
    mocks.prisma.$queryRaw.mockImplementation(definitionClaimQueryFixture({ allowed: false }));
    mocks.prisma.rankCheckRunItem.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      runRankCheckActivity({
        keywordId: "keyword_1",
        rankCheckId: "rank_1",
        runItemId: "item_1",
        source: "manual",
      }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      type: "rank_check_paid_call_already_attempted",
    });

    expect(markRecoveryAttemptStopped).toHaveBeenCalledWith("rank_1", "non_retryable");
    expect(mocks.prisma.rankCheckRunItem.updateMany).toHaveBeenCalledWith({
      data: {
        actualCostCents: null,
        blockedReason: "send_unconfirmed",
        finishedAt: new Date("2026-09-02T08:00:00.000Z"),
        status: "blocked",
      },
      where: { rankCheckId: "rank_1", status: "running" },
    });
    expect(mocks.runKeywordCheckWithFallback).not.toHaveBeenCalled();
  });
});

it("refuses hosted capacity before the one-shot paid claim and makes it non-retryable", async () => {
  const { ProviderCallError } = await import("../providers/call-error");
  mocks.preflight.mockRejectedValueOnce(
    new ProviderCallError("You were not charged.", 0, "provider_capacity_unavailable"),
  );
  mocks.prisma.$queryRaw.mockClear();
  await expect(
    runRankCheckActivity({
      keywordId: "keyword-1",
      rankCheckId: "check-1",
      source: "manual",
      inline: true,
    }),
  ).rejects.toMatchObject({ type: "provider_capacity_unavailable", nonRetryable: true });
  expect(mocks.prisma.$queryRaw).not.toHaveBeenCalled();
  expect(mocks.runKeywordCheckWithFallback).not.toHaveBeenCalled();
  expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
    where: { id: "check-1", status: "running" },
    data: { errorCode: "provider_capacity_unavailable" },
  });
});

it("persists the stored unresolved redirect code when the Live check fails", async () => {
  mocks.prisma.keyword.findUnique.mockResolvedValue({
    id: "keyword_1",
    project: { defaults: { serpDepth: 50 }, domain: "example.com" },
    projectId: "project_1",
    publicId: "kw_a00000000000000000000000",
    rankChecks: [],
    schedule: { serpDepth: 20 },
    text: "rank tracker",
  });
  mocks.prisma.rankCheck.findUnique.mockResolvedValue({
    attempts: [],
    errorCode: "provider_unresolved_redirects",
  });
  mocks.persistFailedRankCheck.mockResolvedValue({
    attempts: [],
    id: "rank_running_1",
    provider: "primary",
    scheduledAt: new Date("2026-01-01T06:00:00.000Z"),
    startedAt: new Date("2026-01-01T06:00:05.000Z"),
  });
  await failRankCheckActivity({
    keywordId: "keyword_1",
    message: "Provider redirects could not be resolved.",
    rankCheckId: "rank_running_1",
  });
  expect(mocks.persistFailedRankCheck).toHaveBeenCalledWith(
    expect.objectContaining({ errorCode: "provider_unresolved_redirects" }),
  );
});

it("preserves the incomplete-coverage code when terminalizing the running failure", async () => {
  mocks.prisma.keyword.findUnique.mockResolvedValue({
    id: "keyword_1",
    project: { defaults: { serpDepth: 20 }, domain: "example.com" },
    projectId: "project_1",
    publicId: "kw_a00000000000000000000000",
    rankChecks: [],
    schedule: { serpDepth: 20 },
    text: "rank tracker",
  });
  mocks.prisma.rankCheck.findUnique.mockResolvedValue({
    attempts: [],
    errorCode: "organic_depth_not_covered",
  });
  mocks.persistFailedRankCheck.mockResolvedValue({
    id: "rank_failed_1",
    publicId: "check_abcdefghijklmnopqrstuvwx",
    checkedAt: new Date(),
    provider: "serpapi",
  });
  await failRankCheckActivity({
    keywordId: "keyword_1",
    message: "Incomplete organic coverage",
    rankCheckId: "rank_running_1",
  });
  expect(mocks.persistFailedRankCheck).toHaveBeenCalledWith(
    expect.objectContaining({ errorCode: "organic_depth_not_covered" }),
  );
});

it("persists errorCode provider_usage_unconfirmed before failing on ProviderUsagePersistenceError", async () => {
  mocks.prisma.rankCheck.updateMany.mockClear();
  mocks.prisma.$queryRaw.mockImplementationOnce(definitionClaimQueryFixture({ allowed: true }));
  mocks.runKeywordCheckWithFallback.mockRejectedValueOnce(new ProviderUsagePersistenceError());
  await expect(
    runRankCheckActivity({
      keywordId: "keyword-1",
      rankCheckId: "check-usage-1",
      source: "manual",
    }),
  ).rejects.toMatchObject({ type: "provider_usage_unconfirmed", nonRetryable: true });
  expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
    data: { errorCode: "provider_usage_unconfirmed" },
    where: { id: "check-usage-1", status: "running" },
  });
});

it("fails deterministic post-claim definition errors non-retryably with errorCode instead of retrying into blocked", async () => {
  const { DefinitionUnavailableError } = await import("@/lib/measurement-definitions/errors");
  mocks.prisma.rankCheck.updateMany.mockClear();
  mocks.prisma.$queryRaw.mockImplementationOnce(definitionClaimQueryFixture({ allowed: true }));
  mocks.runKeywordCheckWithFallback.mockRejectedValueOnce(new DefinitionUnavailableError());

  await expect(
    runRankCheckActivity({
      keywordId: "keyword-1",
      rankCheckId: "check-def-1",
      source: "manual",
    }),
  ).rejects.toMatchObject({
    type: "measurement_definition_unavailable",
    nonRetryable: true,
  });
  expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
    data: { errorCode: "measurement_definition_unavailable" },
    where: { id: "check-def-1", status: "running" },
  });
});

it("sends activity heartbeats every 30s and passes deadlineAtMs + signal during non-inline execution", async () => {
  vi.useFakeTimers();
  const now = new Date("2026-09-02T08:00:00.000Z");
  vi.setSystemTime(now);
  const { Context } = await import("@temporalio/activity");
  const heartbeat = vi.fn();
  const controller = new AbortController();
  const spy = vi.spyOn(Context, "current").mockReturnValue({
    heartbeat,
    cancellationSignal: controller.signal,
    cancelled: new Promise<never>(() => {}),
    info: {
      workflowExecution: { workflowId: "rank-check-keyword_1", runId: "run_manual_1" },
    },
  } as unknown as ReturnType<typeof Context.current>);
  try {
    mocks.prisma.$queryRaw.mockImplementationOnce(definitionClaimQueryFixture({ allowed: true }));
    let capturedInput: Record<string, unknown> | undefined;
    mocks.runKeywordCheckWithFallback.mockImplementationOnce(async (input) => {
      capturedInput = input;
      await new Promise((resolve) => setTimeout(resolve, 65_000));
      return {
        attempts: [],
        keyword: { id: "keyword-1" },
        provider: "dataforseo",
        rankCheck: {
          checkedAt: new Date("2026-09-02T08:01:05.000Z"),
          costCents: 1,
          id: "check-hb-1",
          keywordId: "keyword-1",
          position: 2,
          rankingUrl: "https://example.com/",
        },
      };
    });

    const promise = runRankCheckActivity({
      keywordId: "keyword-1",
      rankCheckId: "check-hb-1",
      source: "manual",
    });
    await vi.advanceTimersByTimeAsync(65_000);
    await promise;

    expect(heartbeat).toHaveBeenCalledTimes(3);
    expect(heartbeat).toHaveBeenCalledWith({
      keywordId: "keyword-1",
      rankCheckId: "check-hb-1",
    });
    expect(capturedInput?.signal).toBe(controller.signal);
    expect(capturedInput?.deadlineAtMs).toBe(now.getTime() + 14 * 60_000);
  } finally {
    spy.mockRestore();
    vi.useRealTimers();
  }
});
