import { recordedDefinitionQueryFixture } from "./recorded-worker-definition.test-fixture";

vi.mock("@/lib/measurement-definitions/worker-session", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/measurement-definitions/worker-session")>();
  const { recordedLiveWorkerDefinition } = await import(
    "@/lib/rank-check/recorded-worker-definition.test-fixture"
  );
  return {
    ...actual,
    liveWorkerDefinition: recordedLiveWorkerDefinition(actual.workerDefinitionOwner),
  };
});

import { errorFromUnknown } from "@/lib/api/error-mapper";
import { resetRateLimitStateForTests } from "@/lib/api/ratelimit";
import { ProviderAllocationExhaustedError } from "@/lib/metering/admission-errors";
import { observationEvidencePolicy } from "@/lib/observation/evidence-metadata";
import type { ObservationRunInput } from "@/lib/observation/types";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { byokTestEvidence, testOwnAdmission } from "@/lib/provider-usage/byok-test-evidence";
import { ProviderCallError } from "@/lib/providers/call-error";
import { encryptSecret } from "@/lib/providers/crypto";
import {
  DeploymentAdmissionExhaustedError,
  OwnProviderKeyRequiredError,
} from "@/lib/providers/execution-extension-errors";
import { clearProviderRateLimitState, ProviderRateLimitedError } from "@/lib/providers/rate-limit";
import { dataForSeoProvider } from "@/lib/providers/serp/dataforseo";
import { serpApiProvider } from "@/lib/providers/serp/serpapi";
import type { SerpProvider, SerpRankResult } from "@/lib/providers/types";
import {
  ProviderRecoveryAdmissionError,
  ProviderUsagePersistenceError,
} from "@/lib/providers/usage";
import { testUsageObserver } from "@/lib/providers/usage-test-observer";
import { getCalculatorPrefill } from "@/lib/queries/cost-calculator";
import type { SerpRankLocation } from "@/lib/serp/location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BudgetExhaustedError } from "./budget";
import {
  loadSerpProviderChain,
  ProviderChainError,
  runCheckWithFallback,
  runKeywordCheckWithFallback,
} from "./fallback";
import { type RankCheckKeywordInput, RankCheckRunnerError } from "./runner";

// Country-level neutral handles, as the runner would hand the provider (design §2.3).
const US_LOCATION: SerpRankLocation = {
  gl: "us",
  hl: "en",
  primaryGeoCode: null,
  primaryGeoName: "United States",
  secondaryGeoName: "United States",
};

const COUNTRY_LOCATION = {
  gl: "us",
  hl: "en",
  kind: "country",
  primaryGeoCode: null,
  primaryGeoName: "United States",
  secondaryGeoName: "United States",
};

function hasRequestHostname(input: string | URL | Request, hostname: string) {
  const requestUrl = new URL(input instanceof Request ? input.url : input);
  return requestUrl.hostname === hostname;
}

const mocks = vi.hoisted(() => ({
  ownProviderKeysRequired: vi.fn(),
  assertBudgetAvailable: vi.fn(),
  assertOperationAccess: vi.fn(),
  evaluateKeywordAlerts: vi.fn(() => Promise.resolve([])),
  notifyRankCheckCompleted: vi.fn(() => Promise.resolve()),
  requireReadableProject: vi.fn(),
  prisma: {
    providerResponseCapture: { create: vi.fn(async () => ({})) },
    meteringUsageEvidence: undefined as unknown as ReturnType<
      typeof byokTestEvidence
    >["meteringUsageEvidence"],
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    auditLog: { create: vi.fn() },
    billingAccess: { findUnique: vi.fn() },
    keyword: {
      count: vi.fn(),
      findUnique: vi.fn(),
      groupBy: vi.fn(),
      findMany: vi.fn(async () => []),
    },
    keywordSchedule: { update: vi.fn() },
    observationItem: { createMany: vi.fn() },
    observationRun: { create: vi.fn().mockResolvedValue({ id: "obs_1" }) },
    project: { findUnique: vi.fn() },
    projectDefaults: { findUnique: vi.fn(), update: vi.fn() },
    providerConnection: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    providerConnectionRate: { findMany: vi.fn() },
    providerCostEntry: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
    alertEvaluationIntent: {
      create: vi.fn(async () => ({})),
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(async () => null),
      updateMany: vi.fn(async () => ({ count: 1 })),
      upsert: vi.fn(async () => ({})),
    },
    rankCheck: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      updateMany: vi.fn(),
    },
    signal: { create: vi.fn() },
  },
}));

const connectionUse = vi.hoisted(() => vi.fn());
vi.mock("@/lib/providers/connection-usage", () => ({ recordProviderConnectionUse: connectionUse }));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
// The public snapshot never requires own keys; the private policy has its own tests.
vi.mock("@/lib/providers/own-key-policy-extension", () => ({
  ownProviderKeysRequired: mocks.ownProviderKeysRequired,
}));
vi.mock("@/lib/operations/access-extension", () => ({
  assertOperationAccessInTransaction: vi.fn(),
  assertOperationAccess: mocks.assertOperationAccess,
}));
vi.mock("@/lib/queries/_auth", () => ({ requireReadableProject: mocks.requireReadableProject }));
vi.mock("@/lib/alerts/evaluate", () => ({ evaluateKeywordAlerts: mocks.evaluateKeywordAlerts }));
vi.mock("@/lib/notifications/events", () => ({
  notifyFirstResultsReady: vi.fn(async () => undefined),
  notifyRankCheckCompleted: mocks.notifyRankCheckCompleted,
}));
vi.mock("./budget", async () => {
  const actual = await vi.importActual<typeof import("./budget")>("./budget");
  return { ...actual, assertBudgetAvailable: mocks.assertBudgetAvailable };
});

const KEYWORD: RankCheckKeywordInput = {
  id: "keyword_1",
  text: "rank tracker",
  location: US_LOCATION,
  device: "desktop",
  domain: "example.com",
};

beforeEach(() => {
  mocks.prisma.meteringUsageEvidence = byokTestEvidence().meteringUsageEvidence;
  mocks.ownProviderKeysRequired.mockResolvedValue(false);
  resetRateLimitStateForTests();
  clearProviderRateLimitState();
  process.env.REDIS_URL = "";
  process.env.BISIBILITY_PROVIDER_RATE_LIMIT_DISABLED = "";
  mocks.assertBudgetAvailable.mockResolvedValue({ capCents: 500, spentCents: 0 });
  mocks.prisma.$transaction.mockImplementation((callback) => callback(mocks.prisma));
  mocks.prisma.auditLog.create.mockResolvedValue({ id: "audit_1" });
  mocks.prisma.signal.create.mockImplementation(({ data }) =>
    Promise.resolve({ id: "signal_1", ...data }),
  );
  mocks.prisma.providerConnectionRate.findMany.mockResolvedValue([]);
  mocks.prisma.project.findUnique.mockResolvedValue({
    publicId: "prj_abcdefghijklmnopqrstuvwx",
    budgetCapCents: 500,
    providerAllocationsInitializedAt: null,
  });
  mocks.prisma.providerConnection.findMany.mockImplementation(({ where }) =>
    Promise.resolve(
      [
        { id: "connection_quota", provider: "serpapi" },
        { id: "connection_metered", provider: "dataforseo" },
        { id: "connection_primary", provider: "dataforseo" },
        { id: "connection_secondary", provider: "serpapi" },
      ].filter((row) => !where.provider || row.provider === where.provider),
    ),
  );
  mocks.prisma.providerConnection.findUnique.mockImplementation(({ where }) =>
    Promise.resolve({
      credentialSource: "own",
      projectId: "project_1",
      provider: /quota|secondary|serpapi|connection_2/.test(where.id) ? "serpapi" : "dataforseo",
    }),
  );
  mocks.prisma.$queryRaw.mockImplementation(recordedDefinitionQueryFixture());
  let persisted: Record<string, unknown> = {};
  mocks.prisma.rankCheck.updateMany.mockImplementation(async ({ data }) => {
    persisted = data;
    return { count: 1 };
  });
  mocks.prisma.rankCheck.findUniqueOrThrow.mockImplementation(async ({ where }) => ({
    id: where.id,
    publicId: "check_abcdefghijklmnopqrstuvwx",
    ...persisted,
  }));
  mocks.prisma.providerCostEntry.create.mockResolvedValue({ id: "cost_1" });
  mocks.prisma.providerCostEntry.createMany.mockResolvedValue({ count: 1 });
  mocks.prisma.providerCostEntry.groupBy.mockImplementation(async () => {
    const result = await mocks.prisma.providerCostEntry.aggregate();
    return [{ credentialSource: "own", _count: result._count, _sum: result._sum }];
  });
  mocks.prisma.rankCheck.findFirst.mockResolvedValue(null);
  mocks.prisma.rankCheck.findUnique.mockResolvedValue({
    keywordId: "keyword_1",
    status: "running",
    provider: "primary",
  });
});

function provider(id: string, fetchRank: SerpProvider["fetchRank"]): SerpProvider {
  return { id, label: id, testConnection: vi.fn(), fetchRank };
}

function ranked(position: number): SerpRankResult {
  return {
    position,
    rankingUrl: `https://example.com/p${position}`,
    costCents: 0,
    checkedAt: new Date("2026-01-01T06:00:00.000Z"),
  };
}

describe("runCheckWithFallback", () => {
  it.each(["account_blocked", "accounting_review"] as const)(
    "falls through a %s refusal to a successful backup",
    async (reason) => {
      const backup = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
      const result = await runCheckWithFallback({
        keyword: KEYWORD,
        schedule: { frequency: "manual" },
        connections: [
          { provider: "primary" },
          { provider: "secondary", credentials: { apiKey: "fixture" } },
        ],
        resolveProvider: (id) => {
          if (id === "primary")
            throw new ProviderRecoveryAdmissionError(reason, { kind: "account" });
          return backup;
        },
      });
      expect(result.provider).toBe("secondary");
      expect(result.attempts).toMatchObject([
        { provider: "primary", reason: "account_blocked", recoveryReason: reason },
      ]);
      expect(backup.fetchRank).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["account_blocked", "account_blocked", "provider_account_blocked"],
    ["accounting_review", "accounting_review", "usage_unconfirmed"],
    ["accounting_review", "account_blocked", "provider_account_blocked"],
  ] as const)(
    "defers when both providers refuse before sending",
    async (first, second, expected) => {
      const result = await runCheckWithFallback({
        keyword: KEYWORD,
        schedule: { frequency: "manual" },
        connections: [{ provider: "primary" }, { provider: "secondary" }],
        resolveProvider: (id) => {
          throw new ProviderRecoveryAdmissionError(id === "primary" ? first : second, {
            kind: "account",
          });
        },
      }).catch((error: unknown) => error);
      expect(result).toBeInstanceOf(ProviderChainError);
      expect(result).toMatchObject({
        deferralReason: expected,
        attempts: [{ reason: "account_blocked" }, { reason: "account_blocked" }],
      });
    },
  );

  it("retains the refusal and a genuine provider failure", async () => {
    const result = await runCheckWithFallback({
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      connections: [{ provider: "primary" }, { provider: "secondary" }],
      resolveProvider: (id) => {
        if (id === "primary")
          throw new ProviderRecoveryAdmissionError("account_blocked", { kind: "account" });
        throw new RankCheckRunnerError("provider_failed", "Sent request rejected.");
      },
    }).catch((error: unknown) => error);
    expect(result).toMatchObject({
      deferralReason: null,
      attempts: [
        { reason: "account_blocked" },
        { message: "Sent request rejected.", reason: "provider_failed" },
      ],
    });
  });

  it.each(["usage_reconciliation_required", "budget_missing"] as const)(
    "stops on the project-level %s budget reason after a refusal",
    async (reason) => {
      const denial = new BudgetExhaustedError({
        projectId: "project",
        capCents: 100,
        spentCents: 100,
        fundingSource: "byok",
        reason,
      });
      const backup = vi.fn(() => {
        throw denial;
      });
      const result = runCheckWithFallback({
        keyword: KEYWORD,
        schedule: { frequency: "manual" },
        connections: [{ provider: "primary" }, { provider: "secondary" }, { provider: "third" }],
        resolveProvider: (id) => {
          if (id === "primary")
            throw new ProviderRecoveryAdmissionError("account_blocked", { kind: "account" });
          return backup();
        },
      });
      await expect(result).rejects.toBe(denial);
      expect(backup).toHaveBeenCalledTimes(1);
    },
  );

  it("never invokes a backup provider after an unconfirmed paid request", async () => {
    const uncertain = new ProviderUsagePersistenceError({ phase: "request" });
    const primary = provider("primary", vi.fn().mockRejectedValue(uncertain));
    const backup = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
    await expect(
      runCheckWithFallback({
        keyword: KEYWORD,
        schedule: { frequency: "manual" },
        connections: [
          { provider: "primary", credentials: { apiKey: "fixture-primary" } },
          { provider: "secondary", credentials: { apiKey: "fixture-secondary" } },
        ],
        resolveProvider: (id) => (id === "primary" ? primary : backup),
      }),
    ).rejects.toBe(uncertain);
    expect(primary.fetchRank).toHaveBeenCalledOnce();
    expect(backup.fetchRank).not.toHaveBeenCalled();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["balance", 402, null, false],
    ["balance", 402, null, true],
    ["budget", 429, "connection", false],
    ["budget", 429, "connection", true],
  ] as const)(
    "carries typed %s exhaustion through fallback to the API",
    async (reason, status, scope, earlierFailure) => {
      const admission = new DeploymentAdmissionExhaustedError(
        reason,
        scope ? { scope, surface: "programmatic" } : undefined,
      );
      let chain: unknown;
      try {
        await runCheckWithFallback({
          connections: [
            ...(earlierFailure ? [{ provider: "serpapi" }] : []),
            { provider: "dataforseo" },
          ],
          keyword: KEYWORD,
          resolveProvider: (id) => {
            if (id === "serpapi")
              throw new RankCheckRunnerError("provider_failed", "Temporary failure.");
            throw admission;
          },
          schedule: { frequency: "manual" },
          source: "api",
        });
      } catch (error) {
        chain = error;
      }
      expect(chain).toBeInstanceOf(ProviderChainError);
      expect((chain as ProviderChainError).attempts).toHaveLength(earlierFailure ? 2 : 1);
      const response = errorFromUnknown(
        chain,
        new Headers({ "Retry-After": "1" }),
        new URL("https://example.com/api/v1/keywords/kw_1/checks"),
      );
      expect(response.status).toBe(status);
      expect(response.headers.get("Retry-After") === null).toBe(reason === "balance");
      const body = await response.json();
      if (scope) expect(body.details).toMatchObject({ scope, surface: "programmatic" });
    },
  );

  it("runs an own-key provider after the account's hosted provider is refused", async () => {
    const hosted = provider(
      "primary",
      vi
        .fn()
        .mockRejectedValue(
          new OwnProviderKeyRequiredError({ capability: "rank_check", provider: "dataforseo" }),
        ),
    );
    const own = provider("secondary", vi.fn().mockResolvedValue(ranked(3)));
    const outcome = await runCheckWithFallback({
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      connections: [
        { provider: "primary", credentials: { apiKey: "fixture-primary" } },
        { provider: "secondary", credentials: { apiKey: "fixture-secondary" } },
      ],
      resolveProvider: (id) => (id === "primary" ? hosted : own),
    });
    expect(outcome.provider).toBe("secondary");
    expect(own.fetchRank).toHaveBeenCalledOnce();
  });

  it("answers byok_required when no own-key provider is left", async () => {
    const refusal = new OwnProviderKeyRequiredError({
      capability: "rank_check",
      provider: "dataforseo",
    });
    const chain = await runCheckWithFallback({
      connections: [{ provider: "dataforseo" }],
      keyword: KEYWORD,
      resolveProvider: () => {
        throw refusal;
      },
      schedule: { frequency: "manual" },
      source: "api",
    }).catch((error: unknown) => error);
    expect((chain as ProviderChainError).admissionExhaustion).toBe(refusal);
    const response = errorFromUnknown(
      chain,
      new Headers(),
      new URL("https://example.com/api/v1/keywords/kw_1/checks"),
    );
    expect(response.status).toBe(403);
    expect((await response.json()).type).toBe("https://bisibility.com/problems/byok_required");
  });

  it("does not reuse an earlier balance error when the last provider fails", async () => {
    const admission = new DeploymentAdmissionExhaustedError("balance");
    const chain = await runCheckWithFallback({
      connections: [{ provider: "dataforseo" }, { provider: "serpapi" }],
      keyword: KEYWORD,
      resolveProvider: (id) => {
        if (id === "dataforseo") throw admission;
        throw new RankCheckRunnerError("provider_failed", "Temporary failure.");
      },
      schedule: { frequency: "manual" },
      source: "api",
    }).catch((error: unknown) => error);
    expect(chain).toBeInstanceOf(ProviderChainError);
    expect((chain as ProviderChainError).admissionExhaustion).toBeUndefined();
    expect(
      errorFromUnknown(
        chain,
        new Headers(),
        new URL("https://example.com/api/v1/keywords/kw_1/checks"),
      ).status,
    ).toBe(502);
  });

  it("uses requested pages for quota allocation preflight", async () => {
    const quota = provider(
      "serpapi",
      vi.fn().mockRejectedValue(new ProviderAllocationExhaustedError("connection_primary", "app")),
    );
    const secondary = provider("dataforseo", vi.fn().mockResolvedValue(ranked(4)));
    mocks.prisma.project.findUnique.mockResolvedValue({
      publicId: "prj_abcdefghijklmnopqrstuvwx",
      budgetCapCents: 5000,
      providerAllocationsInitializedAt: new Date(),
    });
    mocks.prisma.providerConnection.findFirst.mockImplementation(({ where }) =>
      Promise.resolve(
        where.id === "connection_quota"
          ? { allocationAmountPerMonth: 10, allocationUnit: "units" }
          : { allocationAmountPerMonth: null, allocationUnit: null },
      ),
    );
    mocks.prisma.providerCostEntry.aggregate.mockResolvedValue({
      _count: { _all: 9 },
      _sum: { costCents: 0, usageQuantity: 9 },
    });
    mocks.prisma.providerCostEntry.count.mockResolvedValue(0);

    const outcome = await runCheckWithFallback({
      connections: [
        { id: "connection_quota", provider: "serpapi", credentials: { apiKey: "a" } },
        {
          id: "connection_metered",
          provider: "dataforseo",
          credentials: { login: "b", password: "c" },
        },
      ],
      depth: 20,
      keyword: KEYWORD,
      projectId: "project_1",
      resolveProvider: (id) => (id === "serpapi" ? quota : secondary),
      schedule: { frequency: "manual" },
    });

    expect(outcome.provider).toBe("dataforseo");
    expect(quota.fetchRank).toHaveBeenCalledOnce();
    expect(outcome.attempts).toEqual([
      expect.objectContaining({ provider: "serpapi", reason: "allocation_exhausted" }),
    ]);
  });

  it("falls back when the primary connection allocation is exhausted", async () => {
    const primary = provider(
      "dataforseo",
      vi.fn().mockRejectedValue(new ProviderAllocationExhaustedError("connection_primary", "app")),
    );
    const secondary = provider("serpapi", vi.fn().mockResolvedValue(ranked(4)));
    mocks.prisma.project.findUnique.mockResolvedValue({
      publicId: "prj_abcdefghijklmnopqrstuvwx",
      budgetCapCents: 5000,
      providerAllocationsInitializedAt: new Date(),
    });
    mocks.prisma.providerConnection.findFirst.mockImplementation(({ where }) =>
      Promise.resolve(
        where.id === "connection_primary"
          ? { allocationAmountPerMonth: 1, allocationUnit: "cents" }
          : { allocationAmountPerMonth: null, allocationUnit: null },
      ),
    );
    mocks.prisma.providerCostEntry.aggregate.mockResolvedValue({
      _count: { _all: 1 },
      _sum: { costCents: 1, usageQuantity: 1 },
    });

    const outcome = await runCheckWithFallback({
      connections: [
        {
          id: "connection_primary",
          provider: "dataforseo",
          credentials: { login: "a", password: "b" },
        },
        { id: "connection_secondary", provider: "serpapi", credentials: { apiKey: "c" } },
      ],
      keyword: KEYWORD,
      projectId: "project_1",
      resolveProvider: (id) => (id === "dataforseo" ? primary : secondary),
      schedule: { frequency: "manual" },
    });

    expect(outcome.provider).toBe("serpapi");
    expect(primary.fetchRank).toHaveBeenCalledOnce();
    expect(secondary.fetchRank).toHaveBeenCalledOnce();
    expect(outcome.attempts).toEqual([
      expect.objectContaining({
        provider: "dataforseo",
        reason: "allocation_exhausted",
        surface: "app",
      }),
    ]);
  });

  it.each([
    [true, 0],
    [false, 1],
  ])(
    "refuses an own connection without a stored key for a tester account (flagged: %s)",
    async (flagged, dispatched) => {
      const own = provider("serpapi", vi.fn().mockResolvedValue(ranked(4)));
      mocks.prisma.project.findUnique.mockResolvedValue({
        ownerId: "owner_1",
        publicId: "prj_abcdefghijklmnopqrstuvwx",
        budgetCapCents: 5000,
        providerAllocationsInitializedAt: new Date(),
      });
      mocks.ownProviderKeysRequired.mockResolvedValue(flagged);
      mocks.prisma.providerConnection.findFirst.mockResolvedValue({
        allocationAmountPerMonth: null,
        allocationUnit: null,
      });
      mocks.prisma.providerCostEntry.aggregate.mockResolvedValue({
        _count: { _all: 0 },
        _sum: { costCents: 0, usageQuantity: 0 },
      });

      const outcome = await runCheckWithFallback({
        connections: [{ id: "connection_secondary", provider: "serpapi" }],
        keyword: KEYWORD,
        projectId: "project_1",
        resolveProvider: () => own,
        schedule: { frequency: "manual" },
        source: "api",
      }).catch((error: unknown) => error);

      expect(own.fetchRank).toHaveBeenCalledTimes(dispatched);
      if (flagged) {
        expect((outcome as ProviderChainError).admissionExhaustion).toBeInstanceOf(
          OwnProviderKeyRequiredError,
        );
      }
    },
  );

  it("records the exhausted surface and derives it from the chain source", async () => {
    const primary = provider(
      "dataforseo",
      vi
        .fn()
        .mockRejectedValue(
          new ProviderAllocationExhaustedError("connection_primary", "programmatic"),
        ),
    );
    const secondary = provider("serpapi", vi.fn().mockResolvedValue(ranked(4)));
    mocks.prisma.project.findUnique.mockResolvedValue({
      publicId: "prj_abcdefghijklmnopqrstuvwx",
      budgetCapCents: 5000,
      providerAllocationsInitializedAt: new Date(),
    });
    mocks.prisma.providerConnection.findFirst.mockImplementation(({ where }) =>
      Promise.resolve(
        where.id === "connection_primary"
          ? {
              allocationAmountPerMonth: null,
              allocationUnit: null,
              programmaticAllocationAmountPerMonth: 1,
            }
          : { allocationAmountPerMonth: null, allocationUnit: null },
      ),
    );
    mocks.prisma.providerCostEntry.aggregate.mockResolvedValue({
      _count: { _all: 1 },
      _sum: { costCents: 1, usageQuantity: 1 },
    });

    const outcome = await runCheckWithFallback({
      connections: [
        {
          id: "connection_primary",
          provider: "dataforseo",
          credentials: { login: "a", password: "b" },
        },
        { id: "connection_secondary", provider: "serpapi", credentials: { apiKey: "c" } },
      ],
      keyword: KEYWORD,
      projectId: "project_1",
      resolveProvider: (id) => (id === "dataforseo" ? primary : secondary),
      schedule: { frequency: "manual" },
      source: "api",
    });

    expect(outcome.provider).toBe("serpapi");
    expect(primary.fetchRank).toHaveBeenCalledOnce();
    expect(outcome.attempts).toEqual([
      expect.objectContaining({
        provider: "dataforseo",
        reason: "allocation_exhausted",
        surface: "programmatic",
      }),
    ]);
    expect(mocks.prisma.providerCostEntry.aggregate).not.toHaveBeenCalled();
  });

  it.each(["byok", "platform"] as const)(
    "falls back when the %s funding source of the primary reached its project limit",
    async (fundingSource) => {
      const primary = provider(
        "primary",
        vi.fn().mockRejectedValue(
          new BudgetExhaustedError({
            projectId: "project_1",
            capCents: 100,
            spentCents: 100,
            fundingSource,
          }),
        ),
      );
      const secondary = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
      const outcome = await runCheckWithFallback({
        connections: [
          { provider: "primary", credentials: { apiKey: "a" } },
          { provider: "secondary", credentials: { apiKey: "b" } },
        ],
        keyword: KEYWORD,
        resolveProvider: (id) => (id === "primary" ? primary : secondary),
        schedule: { frequency: "manual" },
      });
      expect(outcome.provider).toBe("secondary");
      expect(outcome.attempts).toEqual([
        expect.objectContaining({ provider: "primary", reason: "funding_exhausted" }),
      ]);
    },
  );

  it("keeps the typed budget denial when every provider's funding source is exhausted", async () => {
    const denial = (fundingSource: "byok" | "platform") =>
      new BudgetExhaustedError({
        projectId: "project_1",
        capCents: 1,
        spentCents: 1,
        fundingSource,
      });
    const primary = provider("primary", vi.fn().mockRejectedValue(denial("byok")));
    const last = denial("platform");
    const secondary = provider("secondary", vi.fn().mockRejectedValue(last));
    await expect(
      runCheckWithFallback({
        connections: [
          { provider: "primary", credentials: { apiKey: "a" } },
          { provider: "secondary", credentials: { apiKey: "b" } },
        ],
        keyword: KEYWORD,
        resolveProvider: (id) => (id === "primary" ? primary : secondary),
        schedule: { frequency: "manual" },
      }),
    ).rejects.toBe(last);
  });

  it("stops at the shared project cap without trying the next provider", async () => {
    const cap = new BudgetExhaustedError({ projectId: "project_1", capCents: 1, spentCents: 1 });
    const primary = provider("primary", vi.fn().mockRejectedValue(cap));
    const secondary = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
    await expect(
      runCheckWithFallback({
        connections: [
          { provider: "primary", credentials: { apiKey: "a" } },
          { provider: "secondary", credentials: { apiKey: "b" } },
        ],
        keyword: KEYWORD,
        resolveProvider: (id) => (id === "primary" ? primary : secondary),
        schedule: { frequency: "manual" },
      }),
    ).rejects.toBe(cap);
    expect(secondary.fetchRank).not.toHaveBeenCalled();
  });

  it("does not buy the check again after a charged response failed", async () => {
    const charged = new RankCheckRunnerError("provider_failed", "Partial SERP result.", {
      chargedCents: 0.3,
    });
    const secondary = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
    await expect(
      runCheckWithFallback({
        connections: [
          { provider: "primary", credentials: { apiKey: "a" } },
          { provider: "secondary", credentials: { apiKey: "b" } },
        ],
        keyword: KEYWORD,
        resolveProvider: (id) => {
          if (id === "primary") throw charged;
          return secondary;
        },
        schedule: { frequency: "manual" },
      }),
    ).rejects.toBe(charged);
    expect(secondary.fetchRank).not.toHaveBeenCalled();
  });

  it("falls back to the next provider when the primary fails", async () => {
    const callOrder: string[] = [];
    const primary = provider("primary", vi.fn().mockRejectedValue(new Error("network down")));
    const secondary = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
    const unused = provider("unused", vi.fn().mockResolvedValue(ranked(8)));
    const providers: Record<string, SerpProvider> = { primary, secondary, unused };

    const outcome = await runCheckWithFallback({
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      connections: [
        { provider: "primary", credentials: { apiKey: "a" } },
        { provider: "secondary", credentials: { apiKey: "b" } },
        { provider: "unused", credentials: { apiKey: "c" } },
      ],
      now: new Date("2026-01-01T06:00:00.000Z"),
      resolveProvider: (id) => {
        callOrder.push(id);
        return providers[id];
      },
    });

    expect(outcome.provider).toBe("secondary");
    expect(outcome.result.rankCheck.position).toBe(4);
    expect(outcome.attempts).toEqual([
      { provider: "primary", message: "network down", code: "provider_transient" },
    ]);
    expect(callOrder).toEqual(["primary", "secondary"]);
    expect(secondary.fetchRank).toHaveBeenCalledTimes(1);
    expect(unused.fetchRank).not.toHaveBeenCalled();
  });

  it("keeps a non-default language when DataForSEO fails over to SerpApi", async () => {
    const dataForSeo = provider("dataforseo", vi.fn().mockRejectedValue(new Error("network down")));
    const serpApi = provider("serpapi", vi.fn().mockResolvedValue(ranked(4)));

    await runCheckWithFallback({
      connections: [
        { provider: "dataforseo", credentials: { login: "login", password: "secret" } },
        { provider: "serpapi", credentials: { apiKey: "serp-key" } },
      ],
      keyword: {
        ...KEYWORD,
        location: {
          gl: "es",
          hl: "en",
          primaryGeoCode: 1000080,
          primaryGeoName: "Madrid,Spain",
          secondaryGeoName: "Madrid, Spain",
        },
      },
      locationGranular: true,
      resolveProvider: (id) => (id === "dataforseo" ? dataForSeo : serpApi),
      schedule: { frequency: "manual" },
    });

    expect(serpApi.fetchRank).toHaveBeenCalledWith(
      expect.objectContaining({
        location: expect.objectContaining({ gl: "es", hl: "en" }),
      }),
    );
  });

  it("does not fall through on errors outside the fallback code set", async () => {
    const secondary = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
    const resolveProvider = vi.fn((id: string) => {
      if (id === "primary") {
        throw new RankCheckRunnerError("keyword_not_found", "Unexpected keyword scope error.");
      }
      return secondary;
    });

    const promise = runCheckWithFallback({
      connections: [
        { provider: "primary", credentials: { apiKey: "a" } },
        { provider: "secondary", credentials: { apiKey: "b" } },
      ],
      keyword: KEYWORD,
      resolveProvider,
      schedule: { frequency: "manual" },
    });

    await expect(promise).rejects.toMatchObject({ code: "keyword_not_found" });
    expect(resolveProvider).toHaveBeenCalledTimes(1);
    expect(secondary.fetchRank).not.toHaveBeenCalled();
  });

  it("throws an aggregate ProviderChainError when every provider fails", async () => {
    const providers: Record<string, SerpProvider> = {
      primary: provider("primary", vi.fn().mockRejectedValue(new Error("quota exceeded"))),
      secondary: provider("secondary", vi.fn().mockRejectedValue(new Error("parse error"))),
    };

    const promise = runCheckWithFallback({
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      connections: [
        { provider: "primary", credentials: { apiKey: "a" } },
        { provider: "secondary", credentials: { apiKey: "b" } },
      ],
      resolveProvider: (id) => providers[id],
    });

    await expect(promise).rejects.toBeInstanceOf(ProviderChainError);
    await promise.catch((error: ProviderChainError) => {
      expect(error.attempts).toEqual([
        { provider: "primary", message: "quota exceeded", code: "provider_transient" },
        { provider: "secondary", message: "parse error", code: "provider_transient" },
      ]);
      expect(error.code).toBe("provider_failed");
      expect(error.message).toContain("quota exceeded");
      expect(error.message).toContain("parse error");
    });
  });

  it("throws a typed no-provider error for an empty chain", async () => {
    await expect(
      runCheckWithFallback({
        keyword: KEYWORD,
        schedule: { frequency: "manual" },
        connections: [],
      }),
    ).rejects.toMatchObject({ code: "no_provider_connected" });
  });

  it("advances the chain when the primary is rate-limited", async () => {
    const primary = provider(
      "primary",
      vi.fn().mockRejectedValue(new Error("HTTP 429 too many requests")),
    );
    const secondary = provider("secondary", vi.fn().mockResolvedValue(ranked(7)));
    const providers: Record<string, SerpProvider> = { primary, secondary };

    const outcome = await runCheckWithFallback({
      connections: [
        { provider: "primary", credentials: { apiKey: "a" } },
        { provider: "secondary", credentials: { apiKey: "b" } },
      ],
      keyword: KEYWORD,
      resolveProvider: (id) => providers[id],
      schedule: { frequency: "manual" },
    });

    expect(outcome.provider).toBe("secondary");
    expect(outcome.result.rankCheck.position).toBe(7);
    expect(outcome.attempts).toEqual([
      { message: "HTTP 429 too many requests", provider: "primary", code: "provider_rate_limited" },
    ]);
  });

  it("defers with ProviderRateLimitedError when every provider is rate-limited", async () => {
    const providers: Record<string, SerpProvider> = {
      primary: provider("primary", vi.fn().mockRejectedValue(new Error("429 rate limit reached"))),
      secondary: provider(
        "secondary",
        vi.fn().mockRejectedValue(new Error("too many requests, slow down")),
      ),
    };

    const promise = runCheckWithFallback({
      connections: [
        { provider: "primary", credentials: { apiKey: "a" } },
        { provider: "secondary", credentials: { apiKey: "b" } },
      ],
      keyword: KEYWORD,
      resolveProvider: (id) => providers[id],
      schedule: { frequency: "manual" },
    });

    await expect(promise).rejects.toBeInstanceOf(ProviderRateLimitedError);
    await expect(promise).rejects.not.toBeInstanceOf(ProviderChainError);
  });

  it("classifies the dominant provider error code on the chain error", async () => {
    const billingError = new ProviderCallError("Payment Required", null, "provider_billing");
    const transientError = new ProviderCallError("timeout", null, "provider_transient");
    const providers: Record<string, SerpProvider> = {
      primary: provider("primary", vi.fn().mockRejectedValue(billingError)),
      secondary: provider("secondary", vi.fn().mockRejectedValue(transientError)),
    };

    const promise = runCheckWithFallback({
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      connections: [
        { provider: "primary", credentials: { apiKey: "a" } },
        { provider: "secondary", credentials: { apiKey: "b" } },
      ],
      resolveProvider: (id) => providers[id],
    });

    await expect(promise).rejects.toBeInstanceOf(ProviderChainError);
    await promise.catch((error: ProviderChainError) => {
      expect(error.dominantCode).toBe("provider_billing");
      expect(error.attempts[0].code).toBe("provider_billing");
      expect(error.attempts[1].code).toBe("provider_transient");
    });
  });

  it("picks auth over rate_limited and transient for the dominant code", async () => {
    const authError = new ProviderCallError("Unauthorized", null, "provider_auth");
    const rateLimitedError = new ProviderCallError("429", null, "provider_rate_limited");
    const providers: Record<string, SerpProvider> = {
      primary: provider("primary", vi.fn().mockRejectedValue(rateLimitedError)),
      secondary: provider("secondary", vi.fn().mockRejectedValue(authError)),
    };

    const promise = runCheckWithFallback({
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      connections: [
        { provider: "primary", credentials: { apiKey: "a" } },
        { provider: "secondary", credentials: { apiKey: "b" } },
      ],
      resolveProvider: (id) => providers[id],
    });

    await promise.catch((error: ProviderChainError) => {
      expect(error.dominantCode).toBe("provider_auth");
    });
  });

  it("lets an access denial escape the provider fallback chain", async () => {
    mocks.assertOperationAccess.mockRejectedValueOnce(new OperationAccessDeniedError());
    const primary = provider("dataforseo", vi.fn());
    const secondary = provider("serpapi", vi.fn());

    await expect(
      runCheckWithFallback({
        connections: [
          {
            id: "connection_primary",
            provider: "dataforseo",
            credentials: { login: "a", password: "b" },
          },
          { id: "connection_secondary", provider: "serpapi", credentials: { apiKey: "c" } },
        ],
        keyword: KEYWORD,
        projectId: "project_1",
        resolveProvider: (id) => (id === "dataforseo" ? primary : secondary),
        schedule: { frequency: "manual" },
      }),
    ).rejects.toThrow(OperationAccessDeniedError);

    // The denial is neither rate limiting nor a provider failure, so it must
    // not fall through to the next provider or surface as a chain error.
    expect(mocks.assertOperationAccess).toHaveBeenCalledTimes(1);
    expect(primary.fetchRank).not.toHaveBeenCalled();
    expect(secondary.fetchRank).not.toHaveBeenCalled();
  });
});

describe("loadSerpProviderChain", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("orders the chain by priority and provider id", async () => {
    mocks.prisma.providerConnection.findMany
      .mockResolvedValueOnce([
        { credentialsEncrypted: "ciphertext-1", id: "connection_1", provider: "dataforseo" },
        { credentialsEncrypted: "ciphertext-2", id: "connection_2", provider: "serpapi" },
      ])
      .mockResolvedValueOnce([]);

    const chain = await loadSerpProviderChain("project_1");

    expect(mocks.prisma.providerConnection.findMany).toHaveBeenCalledWith({
      orderBy: [{ priority: "asc" }, { provider: "asc" }],
      where: {
        enabled: true,
        kind: "serp",
        projectId: "project_1",
        status: "connected",
      },
    });
    expect(chain).toEqual([
      {
        costPerCheckCents: null,
        credentialsEncrypted: "ciphertext-1",
        id: "connection_1",
        provider: "dataforseo",
        rateContext: { entries: [], manualAmountCents: null },
      },
      {
        costPerCheckCents: null,
        credentialsEncrypted: "ciphertext-2",
        id: "connection_2",
        provider: "serpapi",
        rateContext: { entries: [], manualAmountCents: null },
      },
    ]);
  });

  it("restricts a manual provider-specific chain to the requested provider", async () => {
    mocks.prisma.providerConnectionRate.findMany.mockResolvedValueOnce([
      { connectionId: "connection_serpapi", feature: "rank_check", amountCents: 0.7 },
    ]);
    mocks.prisma.providerConnection.findMany
      .mockResolvedValueOnce([
        {
          costPerCheckCents: 0.7,
          credentialsEncrypted: "ciphertext-serpapi",
          id: "connection_serpapi",
          provider: "serpapi",
        },
      ])
      .mockResolvedValueOnce([]);

    const chain = await loadSerpProviderChain("project_1", "serpapi");

    expect(mocks.prisma.providerConnection.findMany).toHaveBeenCalledWith({
      orderBy: [{ priority: "asc" }, { provider: "asc" }],
      where: {
        enabled: true,
        kind: "serp",
        projectId: "project_1",
        provider: "serpapi",
        status: "connected",
      },
    });
    expect(chain).toEqual([
      {
        costPerCheckCents: 0.7,
        credentialsEncrypted: "ciphertext-serpapi",
        id: "connection_serpapi",
        provider: "serpapi",
        rateContext: { entries: [], manualAmountCents: 0.7 },
      },
    ]);
  });

  it("coalesces provider-rate queries across a concurrent keyword run", async () => {
    let resolveConnections:
      | ((connections: Array<{ id: string; provider: string }>) => void)
      | undefined;
    mocks.prisma.providerConnection.findMany
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveConnections = resolve;
        }),
      )
      .mockResolvedValueOnce([]);

    const loads = Array.from({ length: 500 }, () => loadSerpProviderChain("project_1"));
    expect(mocks.prisma.providerConnection.findMany).toHaveBeenCalledTimes(1);

    resolveConnections?.([{ id: "connection_1", provider: "dataforseo" }]);
    await Promise.all(loads);

    expect(mocks.prisma.providerConnection.findMany).toHaveBeenCalledTimes(2);
    expect(mocks.prisma.providerConnectionRate.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe("runKeywordCheckWithFallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("carries the origin source, trigger and paying credential into the provider attribution", async () => {
    const fetchMock = vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            cost: 0.0006,
            status_code: 20000,
            tasks: [{ cost: 0.0006, result: [{ items: [] }], status_code: 20000 }],
          }),
          { headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: COUNTRY_LOCATION,
      project: {
        budgetCapCents: 500,
        defaults: { frequency: "daily", jitterMinutes: 0, serpDepth: 100 },
        domain: "example.com",
        id: "project_1",
        writeMode: "active",
      },
      projectId: "project_1",
      rankChecks: [],
      schedule: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        id: "connection_dataforseo",
        costPerCheckCents: 1,
        credentialsEncrypted: encryptSecret(JSON.stringify({ login: "login", password: "secret" })),
        provider: "dataforseo",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_dataforseo" });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    await runKeywordCheckWithFallback({
      rankCheckId: "rank_1",
      credential: { id: "key_1", kind: "project_key" },
      keywordId: "keyword_1",
      resolveProvider: () => dataForSeoProvider,
      source: "api",
      trigger: "scheduled",
    });

    const body = JSON.parse(
      new TextDecoder().decode(fetchMock.mock.calls[0]?.[1]?.body as Uint8Array),
    );
    expect(body[0].tag).toContain("src=api;trg=scheduled");
    expect(mocks.prisma.meteringUsageEvidence.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          credentialId: "key_1",
          credentialKind: "project_key",
          source: "api",
        }),
      }),
    );
  });

  it("integrates a top-10 schedule with provider requests, persistence, budget, and top-100 calculator prefill", async () => {
    const fetchMock = vi.fn((url: string | URL | Request, _init?: RequestInit) => {
      if (hasRequestHostname(url, "serpapi.com")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              search_metadata: { id: "paid-top10", status: "Success" },
              organic_results: [{ link: "https://example.com", position: 4 }],
            }),
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            cost: 0.0006,
            status_code: 20000,
            tasks: [{ cost: 0.0006, result: [{ items: [] }], status_code: 20000 }],
          }),
          { headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: COUNTRY_LOCATION,
      project: {
        budgetCapCents: 500,
        defaults: { frequency: "daily", jitterMinutes: 0, serpDepth: 100 },
        domain: "example.com",
        id: "project_1",
        writeMode: "active",
      },
      projectId: "project_1",
      rankChecks: [],
      schedule: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        id: "connection_serpapi",
        costPerCheckCents: null,
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "serp-key" })),
        provider: "serpapi",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_serpapi" });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    await runKeywordCheckWithFallback({
      rankCheckId: "rank_1",
      keywordId: "keyword_1",
      resolveProvider: () => serpApiProvider,
    });

    expect(
      fetchMock.mock.calls.filter(([url]) => hasRequestHostname(url, "serpapi.com")),
    ).toHaveLength(1);
    expect(mocks.assertBudgetAvailable).not.toHaveBeenCalled();
    expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
      where: { id: "rank_1", status: "running" },
      data: expect.objectContaining({
        costCents: 0,
        billingUnits: 1,
        estimatedCostCents: null,
        requestedDepth: 10,
      }),
    });

    await dataForSeoProvider.fetchRank({
      credentials: { login: "login", password: "secret", usageObserver: testUsageObserver },
      depth: 10,
      device: "desktop",
      domain: "example.com",
      keyword: "rank tracker",
      location: US_LOCATION,
    });
    const dataForSeoCall = fetchMock.mock.calls.find(([url]) =>
      hasRequestHostname(url, "api.dataforseo.com"),
    );
    expect(JSON.parse(String(dataForSeoCall?.[1]?.body))).toEqual([
      expect.objectContaining({ depth: 10 }),
    ]);

    mocks.requireReadableProject.mockResolvedValue({
      project: { id: "project_1", name: "Example" },
    });
    mocks.prisma.keyword.count.mockResolvedValue(1);
    mocks.prisma.keyword.groupBy.mockResolvedValue([
      { _count: { _all: 1 }, device: "desktop", locationId: "loc_us" },
    ]);
    mocks.prisma.projectDefaults.findUnique.mockResolvedValue({
      frequency: "daily",
      serpDepth: 100,
    });
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      costPerCheckCents: null,
      provider: "serpapi",
    });

    await expect(getCalculatorPrefill("prj_a00000000000000000000000")).resolves.toMatchObject({
      depth: 100,
    });
  });

  it("persists the observation the provider captured with the rank check", async () => {
    const observation: ObservationRunInput = {
      provider: "serpapi",
      surface: "web_serp",
      engine: "google",
      requestPolicy: observationEvidencePolicy(
        { depth: 10, stopOnMatch: true, forcedAiOverview: false },
        "serpapi-observation-v1",
      ),
      completeness: "complete",
      configuredScope: { location: "United States", language: "en", device: "desktop" },
      executedAt: new Date("2026-01-01T06:00:00.000Z"),
      items: [
        {
          resultKind: "local_pack",
          blockPosition: 1,
          positionInBlock: 1,
          businessName: "Example Bakery",
          domain: "example.com",
          rawFragment: { title: "Example Bakery" },
        },
      ],
    };
    const capturing = provider("serpapi", vi.fn().mockResolvedValue({ ...ranked(3), observation }));
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: COUNTRY_LOCATION,
      project: {
        budgetCapCents: 500,
        defaults: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
        domain: "example.com",
        id: "project_1",
        writeMode: "active",
      },
      projectId: "project_1",
      rankChecks: [],
      schedule: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        costPerCheckCents: null,
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "serp-key" })),
        provider: "serpapi",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_serpapi" });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    await runKeywordCheckWithFallback({
      rankCheckId: "rank_1",
      keywordId: "keyword_1",
      resolveProvider: () => capturing,
    });

    expect(mocks.prisma.observationRun.create).toHaveBeenCalledOnce();
    expect(mocks.prisma.observationRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        completeness: "complete",
        projectId: "project_1",
        provider: "serpapi",
        rankCheckId: "rank_1",
      }),
    });
    expect(mocks.prisma.observationItem.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          businessName: "Example Bakery",
          observationRunId: "obs_1",
          ordinal: 0,
          resultKind: "local_pack",
        }),
      ],
    });
  });

  it.each([
    {
      checkSchedule: null,
      expectedDepth: 10,
      expectedStopOnMatch: false,
      label: "schedule override",
      projectDefaults: {
        frequency: "daily",
        jitterMinutes: 0,
        serpDepth: 50,
        serpStopOnMatch: false,
      },
      schedule: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
    },
    {
      checkSchedule: null,
      expectedDepth: 20,
      expectedStopOnMatch: true,
      label: "project default",
      projectDefaults: { frequency: "daily", jitterMinutes: 0, serpDepth: 20 },
      schedule: null,
    },
    {
      checkSchedule: null,
      expectedDepth: 100,
      expectedStopOnMatch: true,
      label: "system default",
      projectDefaults: null,
      schedule: null,
    },
    {
      checkSchedule: { serpDepth: null },
      expectedDepth: 20,
      expectedStopOnMatch: true,
      label: "assigned schedule inheriting the project instead of stale keyword depth",
      projectDefaults: { frequency: "daily", jitterMinutes: 0, serpDepth: 20 },
      schedule: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
    },
    {
      checkSchedule: { serpDepth: 50 },
      expectedDepth: 50,
      expectedStopOnMatch: true,
      label: "assigned schedule pinned depth",
      projectDefaults: { frequency: "daily", jitterMinutes: 0, serpDepth: 20 },
      schedule: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
    },
  ] as const)(
    "resolves depth from the $label",
    async ({ expectedDepth, expectedStopOnMatch, projectDefaults, schedule, checkSchedule }) => {
      const fetchRank = vi.fn().mockResolvedValue(ranked(5));
      const primary = provider("serpapi", fetchRank);
      mocks.prisma.keyword.findUnique.mockResolvedValue({
        _count: { rankChecks: 2 },
        device: "desktop",
        id: "keyword_1",
        publicId: "kw_a00000000000000000000000",
        location: "United States",
        locationRef: COUNTRY_LOCATION,
        project: { defaults: projectDefaults, domain: "example.com" },
        projectId: "project_1",
        rankChecks: [],
        schedule,
        checkSchedule,
        text: "rank tracker",
      });
      mocks.prisma.providerConnection.findMany.mockResolvedValue([
        {
          credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "primary-key" })),
          provider: "serpapi",
        },
      ]);
      mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_primary" });
      mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: "rank_1", ...data }),
      );

      await runKeywordCheckWithFallback({
        rankCheckId: "rank_1",
        keywordId: "keyword_1",
        resolveProvider: () => primary,
      });

      expect(fetchRank).toHaveBeenCalledWith(
        expect.objectContaining({
          completedCheckCount: 2,
          depth: expectedDepth,
          stopOnMatch: expectedDepth === 20 ? false : expectedStopOnMatch,
        }),
      );
      expect(mocks.prisma.rankCheck.updateMany).toHaveBeenCalledWith({
        where: { id: "rank_1", status: "running" },
        data: expect.objectContaining({ requestedDepth: expectedDepth }),
      });
    },
  );

  it("rejects a missing Location relation before the provider can receive a request", async () => {
    const fetchRank = vi.fn().mockResolvedValue(ranked(5));
    const primary = provider("primary", fetchRank);
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "Paris",
      locationRef: null,
      project: { defaults: { frequency: "daily", jitterMinutes: 0 }, domain: "example.com" },
      projectId: "project_1",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "primary-key" })),
        provider: "primary",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_primary" });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    await expect(
      runKeywordCheckWithFallback({ keywordId: "keyword_1", resolveProvider: () => primary }),
    ).rejects.toThrow("Keyword location relation is required.");
    expect(fetchRank).not.toHaveBeenCalled();
  });

  it("rejects malformed Location provider handles before the provider can receive a request", async () => {
    const fetchRank = vi.fn().mockResolvedValue(ranked(5));
    const primary = provider("primary", fetchRank);
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: {
        gl: "us",
        hl: "en",
        kind: "country",
        primaryGeoCode: null,
        primaryGeoName: "",
        secondaryGeoName: "United States",
      },
      project: { defaults: { frequency: "daily", jitterMinutes: 0 }, domain: "example.com" },
      projectId: "project_1",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "primary-key" })),
        provider: "primary",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_primary" });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    await expect(
      runKeywordCheckWithFallback({ keywordId: "keyword_1", resolveProvider: () => primary }),
    ).rejects.toThrow("Keyword location relation contains invalid provider handles.");
    expect(fetchRank).not.toHaveBeenCalled();
  });

  it("builds the neutral object from a joined Location row without re-resolving", async () => {
    const fetchRank = vi.fn().mockResolvedValue(ranked(2));
    const primary = provider("primary", fetchRank);
    // A resolved city row: the runner projects its stored handles straight through.
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: {
        gl: "us",
        hl: "en",
        kind: "city",
        primaryGeoCode: 1026339,
        primaryGeoName: "Austin,Texas,United States",
        secondaryGeoName: "Austin, Texas, United States",
      },
      project: { defaults: { frequency: "daily", jitterMinutes: 0 }, domain: "example.com" },
      projectId: "project_1",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "primary-key" })),
        provider: "primary",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_primary" });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    await runKeywordCheckWithFallback({ keywordId: "keyword_1", resolveProvider: () => primary });

    expect(fetchRank).toHaveBeenCalledWith(
      expect.objectContaining({
        location: {
          gl: "us",
          hl: "en",
          primaryGeoCode: 1026339,
          primaryGeoName: "Austin,Texas,United States",
          secondaryGeoName: "Austin, Texas, United States",
        },
      }),
    );
  });

  it("degrades a code-only city to the country handle for the code-based provider", async () => {
    // A city resolved only by name must degrade for a code-based provider lacking
    // its numeric handle.
    const fetchRank = vi.fn().mockResolvedValue(ranked(3));
    const codeBased = provider("dataforseo", fetchRank);
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: {
        gl: "us",
        hl: "en",
        kind: "city",
        primaryGeoCode: null,
        primaryGeoName: "Austin, Texas, United States",
        secondaryGeoName: "Austin, Texas, United States",
      },
      project: { defaults: { frequency: "daily", jitterMinutes: 0 }, domain: "example.com" },
      projectId: "project_1",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        credentialsEncrypted: encryptSecret(JSON.stringify({ login: "u", password: "p" })),
        provider: "dataforseo",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_dfs" });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    await runKeywordCheckWithFallback({
      rankCheckId: "rank_1",
      keywordId: "keyword_1",
      resolveProvider: () => codeBased,
    });

    // Degraded to the country name (reconstructed from gl) so the name fallback can
    // match; gl/hl are preserved as localization hints.
    const call = fetchRank.mock.calls[0][0];
    expect(call.location.primaryGeoCode).toBeNull();
    expect(call.location.primaryGeoName).toBe("United States");
    expect(call.location.secondaryGeoName).toBe("United States");
    expect(call.location.gl).toBe("us");
    expect(call.location.hl).toBe("en");
  });

  it("loads the enabled chain, persists the fallback winner, and keeps previous raw", async () => {
    const previousRaw = { competitors_above: [], serp_features: [] };
    const primary = provider("primary", vi.fn().mockRejectedValue(new Error("quota exceeded")));
    const secondary = provider("secondary", vi.fn().mockResolvedValue(ranked(4)));
    const providers: Record<string, SerpProvider> = { primary, secondary };
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: COUNTRY_LOCATION,
      project: { defaults: { frequency: "daily", jitterMinutes: 0 }, domain: "example.com" },
      projectId: "project_1",
      rankChecks: [{ position: 8, raw: previousRaw }],
      schedule: null,
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "primary-key" })),
        provider: "primary",
      },
      {
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "secondary-key" })),
        provider: "secondary",
      },
    ]);
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({ id: "connection_secondary" });
    mocks.prisma.rankCheck.findFirst.mockResolvedValue({
      normalizationVersion: "v2",
      position: 8,
      rankingUrl: "https://example.com/old",
      raw: previousRaw,
      requestedDepth: 100,
    });
    mocks.prisma.rankCheck.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: "rank_1", ...data }),
    );

    const outcome = await runKeywordCheckWithFallback({
      keywordId: "keyword_1",
      resolveProvider: (id) => providers[id],
    });

    expect(outcome.provider).toBe("secondary");
    expect(outcome.attempts).toEqual([
      { message: "quota exceeded", provider: "primary", code: "provider_transient" },
    ]);
    expect(mocks.prisma.rankCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ position: 4, previousPosition: 8, provider: "secondary" }),
    });
    expect(mocks.evaluateKeywordAlerts).toHaveBeenCalledWith(
      "keyword_1",
      { position: 8, raw: previousRaw },
      expect.objectContaining({ rankCheckId: "rank_1" }),
      { comparisonAllowed: true, deliveryMode: "immediate" },
    );
    expect(mocks.prisma.rankCheck.findFirst).toHaveBeenCalledWith({
      orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
      where: {
        keywordId: "keyword_1",
        normalizationVersion: "v2",
        requestedDepth: 100,
        status: "completed",
      },
    });
    expect(connectionUse).toHaveBeenCalledWith(
      expect.anything(),
      "connection_secondary",
      new Date("2026-01-01T06:00:00.000Z"),
    );
  });

  it("propagates the shared project cap for initialized projects", async () => {
    const primary = provider(
      "dataforseo",
      vi
        .fn()
        .mockRejectedValue(
          new BudgetExhaustedError({ capCents: 10, projectId: "project_1", spentCents: 50 }),
        ),
    );
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      publicId: "kw_a00000000000000000000000",
      location: "United States",
      locationRef: COUNTRY_LOCATION,
      project: {
        budgetCapCents: 10,
        defaults: { frequency: "daily", jitterMinutes: 0 },
        domain: "example.com",
        id: "project_1",
        providerAllocationsInitializedAt: new Date("2026-08-01T00:00:00.000Z"),
        writeMode: "active",
      },
      projectId: "project_1",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        costPerCheckCents: 0.75,
        credentialsEncrypted: encryptSecret(
          JSON.stringify({ login: "primary-login", password: "primary-password" }),
        ),
        id: "connection_primary",
        provider: "dataforseo",
      },
    ]);
    mocks.prisma.project.findUnique.mockResolvedValue({
      publicId: "prj_abcdefghijklmnopqrstuvwx",
      budgetCapCents: 10,
      providerAllocationsInitializedAt: new Date("2026-08-01T00:00:00.000Z"),
    });
    mocks.prisma.providerConnection.findFirst.mockResolvedValue({
      allocationAmountPerMonth: 100,
      allocationUnit: "cents",
    });
    mocks.prisma.providerCostEntry.aggregate.mockResolvedValue({
      _count: { _all: 1 },
      _sum: { costCents: 50, usageQuantity: null },
    });
    mocks.assertBudgetAvailable.mockRejectedValue(
      new BudgetExhaustedError({ capCents: 10, projectId: "project_1", spentCents: 50 }),
    );

    await expect(
      runKeywordCheckWithFallback({ keywordId: "keyword_1", resolveProvider: () => primary }),
    ).rejects.toMatchObject({ code: "budget_exhausted" });

    expect(primary.fetchRank).toHaveBeenCalledOnce();
    expect(mocks.assertBudgetAvailable).not.toHaveBeenCalled();
  });

  it("checks the budget with the primary connection cost estimate before provider execution", async () => {
    const primary = provider(
      "primary",
      vi
        .fn()
        .mockRejectedValue(
          new BudgetExhaustedError({ capCents: 10, projectId: "project_1", spentCents: 9.5 }),
        ),
    );
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      location: "United States",
      locationRef: COUNTRY_LOCATION,
      project: {
        budgetCapCents: 10,
        defaults: { frequency: "daily", jitterMinutes: 0 },
        domain: "example.com",
        id: "project_1",
        writeMode: "active",
      },
      projectId: "project_1",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        costPerCheckCents: 0.75,
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "primary-key" })),
        provider: "primary",
      },
    ]);
    mocks.assertBudgetAvailable.mockRejectedValue(
      new BudgetExhaustedError({ capCents: 10, projectId: "project_1", spentCents: 9.5 }),
    );
    mocks.prisma.project.findUnique.mockResolvedValue({
      publicId: "prj_abcdefghijklmnopqrstuvwx",
      budgetCapCents: 10,
      providerAllocationsInitializedAt: null,
    });

    await expect(
      runKeywordCheckWithFallback({ keywordId: "keyword_1", resolveProvider: () => primary }),
    ).rejects.toMatchObject({ code: "budget_exhausted", status: 429 });

    expect(mocks.assertBudgetAvailable).not.toHaveBeenCalled();
    expect(primary.fetchRank).toHaveBeenCalledOnce();
  });

  it("keeps five plan-priced SerpApi zero reports on the list-rate budget gate", async () => {
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      location: "United States",
      locationRef: COUNTRY_LOCATION,
      project: {
        budgetCapCents: 500,
        defaults: { frequency: "daily", jitterMinutes: 0 },
        domain: "example.com",
        id: "project_1",
        writeMode: "active",
      },
      projectId: "project_1",
      rankChecks: [],
      schedule: { frequency: "daily", jitterMinutes: 0, serpDepth: 10 },
      text: "rank tracker",
    });
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      {
        costPerCheckCents: null,
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: "primary-key" })),
        id: "connection_serpapi",
        provider: "serpapi",
      },
    ]);
    mocks.prisma.$queryRaw.mockResolvedValue(
      Array.from({ length: 5 }, (_, index) => ({
        cached: false,
        connectionId: "connection_serpapi",
        costCents: 0,
        createdAt: new Date(`2026-07-${String(20 + index).padStart(2, "0")}T00:00:00.000Z`),
        failed: false,
        feature: "rank_check",
        unitCostCents: null,
      })),
    );
    mocks.assertBudgetAvailable.mockRejectedValue(
      new BudgetExhaustedError({ capCents: 500, projectId: "project_1", spentCents: 499.95 }),
    );

    testOwnAdmission.reserve.mockRejectedValueOnce(
      new BudgetExhaustedError({ capCents: 500, projectId: "project_1", spentCents: 499.95 }),
    );
    await expect(
      runKeywordCheckWithFallback({
        keywordId: "keyword_1",
        resolveProvider: () => serpApiProvider,
      }),
    ).rejects.toMatchObject({ code: "budget_exhausted", status: 429 });

    expect(mocks.assertBudgetAvailable).not.toHaveBeenCalled();
    expect(mocks.prisma.providerCostEntry.create).not.toHaveBeenCalled();
  });

  it("does not call providers when the project is in migration hold", async () => {
    mocks.prisma.keyword.findUnique.mockResolvedValue({
      device: "desktop",
      id: "keyword_1",
      location: "United States",
      project: {
        defaults: { frequency: "daily", jitterMinutes: 0 },
        domain: "example.com",
        id: "project_1",
        writeMode: "migration_hold",
      },
      projectId: "project_1",
      rankChecks: [],
      schedule: null,
      text: "rank tracker",
    });

    await expect(runKeywordCheckWithFallback({ keywordId: "keyword_1" })).rejects.toMatchObject({
      code: "project_read_only",
    });

    expect(mocks.prisma.providerConnection.findMany).not.toHaveBeenCalled();
    expect(mocks.assertBudgetAvailable).not.toHaveBeenCalled();
  });
});

vi.mock("@/lib/provider-usage/admission-extension", () => ({ ownAdmission: testOwnAdmission }));

describe("mixed funding refusals", () => {
  it.each(["allocation", "failure", "rate"])(
    "preserves funding HTTP status after %s",
    async (first) => {
      const funding = new BudgetExhaustedError({
        projectId: "project_1",
        capCents: 0,
        spentCents: 0,
        fundingSource: "byok",
      });
      const chain = await runCheckWithFallback({
        connections: [{ provider: "first" }, { provider: "last" }],
        keyword: KEYWORD,
        schedule: { frequency: "manual" },
        source: "api",
        resolveProvider: (id) => {
          if (id === "last") throw funding;
          if (first === "allocation")
            throw new ProviderAllocationExhaustedError("connection", "programmatic");
          throw new RankCheckRunnerError(
            first === "rate" ? "provider_rate_limited" : "provider_failed",
            "Unavailable",
          );
        },
      }).catch((error: unknown) => error);
      expect(chain).toBeInstanceOf(ProviderChainError);
      const response = errorFromUnknown(
        chain,
        new Headers(),
        new URL("https://example.com/api/v1/checks"),
      );
      expect(response.status).toBe(429);
      expect((await response.json()).type).toBe("https://bisibility.com/problems/budget_exhausted");
    },
  );
  it("does not reuse funding exhaustion after a provider failure", async () => {
    const chain = await runCheckWithFallback({
      connections: [{ provider: "first" }, { provider: "last" }],
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      source: "api",
      resolveProvider: (id) => {
        if (id === "first")
          throw new BudgetExhaustedError({
            projectId: "project_1",
            capCents: 0,
            spentCents: 0,
            fundingSource: "platform",
          });
        throw new RankCheckRunnerError("provider_failed", "Unavailable");
      },
    }).catch((error: unknown) => error);
    expect(
      errorFromUnknown(chain, new Headers(), new URL("https://example.com/api/v1/checks")).status,
    ).toBe(502);
  });
});

it("preserves incomplete coverage after an earlier blocked provider without a third purchase", async () => {
  const { OrganicCoverageError } = await import("@/lib/providers/serp/organic-coverage-error");
  const cause = new OrganicCoverageError("19/20");
  const expected = new RankCheckRunnerError("provider_failed", cause.message, {
    cause,
    chargedCents: 0,
  });
  const third = vi.fn();
  await expect(
    runCheckWithFallback({
      keyword: KEYWORD,
      schedule: { frequency: "manual" },
      connections: [
        { provider: "primary" },
        { provider: "secondary", credentials: { apiKey: "fixture" } },
        { provider: "third" },
      ],
      resolveProvider: (id) => {
        if (id === "primary")
          throw new ProviderRecoveryAdmissionError("account_blocked", { kind: "account" });
        if (id === "secondary") throw expected;
        return third();
      },
    }),
  ).rejects.toBe(expected);
  expect(third).not.toHaveBeenCalled();
});
