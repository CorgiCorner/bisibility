import { resetRecordedWorkerDefinition } from "@/lib/rank-check/recorded-worker-definition.test-fixture";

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

import { DefinitionUnavailableError } from "@/lib/measurement-definitions/errors";
import * as workerDefinitions from "@/lib/measurement-definitions/worker-session";
import { WeeklyRequestCapError } from "@/lib/operations/weekly-request-error";
import type { SerpProvider } from "@/lib/providers/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  startExecution: vi.fn(),
  hostedRankEstimate: vi.fn(),
  fetchRank: vi.fn(),
  attribution: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { providerConnection: { findUnique: mocks.connection } },
}));
vi.mock("@/lib/operations/access-extension", () => ({
  assertOperationAccessInTransaction: vi.fn(),
  assertOperationAccess: vi.fn(),
}));
vi.mock("@/lib/providers/execution-extension", () => ({
  deploymentRankUsesNativeUnits: async () => false,
  hostedRankCheckEstimatedCostCents: mocks.hostedRankEstimate,
  startDeploymentExecution: mocks.startExecution,
}));
vi.mock("@/lib/provider-usage/tag", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/provider-usage/tag")>()),
  createProviderRequestAttribution: mocks.attribution,
}));
vi.mock("@/lib/providers/rate-limit", () => ({
  consumeProviderLimit: vi.fn().mockResolvedValue({ success: true }),
  writeCooldown: vi.fn(),
}));

import { runCheck } from "./runner";

const attribution = {
  context: {
    correlationId: "check_1",
    feature: "rank_check" as const,
    projectId: "project_1",
    source: "app" as const,
    trigger: "manual" as const,
  },
  tag: "fixture-tag",
};

function input(provider: SerpProvider) {
  return {
    connection: {
      credentials: { login: "fixture", password: "fixture" },
      id: "connection_1",
      provider: "dataforseo",
    },
    keyword: {
      device: "desktop" as const,
      domain: "example.com",
      id: "keyword_1",
      location: {
        gl: "us",
        hl: "en",
        primaryGeoCode: null,
        primaryGeoName: "United States",
        secondaryGeoName: "United States",
      },
      text: "rank fixture",
    },
    projectId: "project_1",
    provider,
    providerUsage: attribution,
    rankCheckId: "check_1",
    schedule: { frequency: "manual" as const },
  };
}

const provider: SerpProvider = {
  id: "dataforseo",
  label: "Fixture",
  testConnection: vi.fn(),
  fetchRank: mocks.fetchRank,
};

it("preserves a weekly hosted refusal and finishes the execution without fallback", async () => {
  const denial = new WeeklyRequestCapError("2026-11-12T00:00:00Z");
  const finish = vi.fn();
  mocks.connection.mockResolvedValue({
    credentialSource: "hosted",
    projectId: "project_1",
    provider: "dataforseo",
  });
  mocks.startExecution.mockResolvedValue({
    credentials: {},
    started: true,
    costCents: null,
    lastRequestCostCents: null,
    finish,
  });
  mocks.fetchRank.mockRejectedValueOnce(denial);
  await expect(runCheck(input(provider))).rejects.toBe(denial);
  expect(finish).toHaveBeenCalledOnce();
});

beforeEach(() => {
  resetRecordedWorkerDefinition();
  vi.clearAllMocks();
  mocks.attribution.mockResolvedValue(attribution);
  mocks.hostedRankEstimate.mockReturnValue(null);
  mocks.fetchRank.mockResolvedValue({ checkedAt: new Date(), costCents: 0.2, position: 2 });
});

describe("live rank deployment boundary", () => {
  it("refuses a missing captured definition before any paid provider or deployment call", async () => {
    vi.spyOn(workerDefinitions, "liveWorkerDefinition").mockRejectedValueOnce(
      new DefinitionUnavailableError(),
    );
    await expect(runCheck(input(provider))).rejects.toBeInstanceOf(DefinitionUnavailableError);
    expect(mocks.fetchRank).not.toHaveBeenCalled();
    expect(mocks.startExecution).not.toHaveBeenCalled();
    expect(mocks.attribution).not.toHaveBeenCalled();
  });

  it("uses own credentials without calling the private execution port", async () => {
    mocks.connection.mockResolvedValue({
      credentialSource: "own",
      projectId: "project_1",
      provider: "dataforseo",
    });
    await runCheck(input(provider));
    expect(mocks.startExecution).not.toHaveBeenCalled();
    expect(mocks.fetchRank).toHaveBeenCalledOnce();
  });

  it("uses hosted credentials and credit attribution with an inactive saved key", async () => {
    mocks.connection.mockResolvedValue({
      credentialSource: "hosted",
      projectId: "project_1",
      provider: "dataforseo",
    });
    const credentials = { login: "hosted", password: "hosted-secret" };
    const finish = vi.fn();
    mocks.startExecution.mockResolvedValue({
      credentials,
      started: true,
      costCents: 0.3,
      quantity: 1,
      finish,
    });
    const request = {
      ...input(provider),
      connection: {
        ...input(provider).connection,
        credentialSource: "hosted",
        credentialsEncrypted: "retained-key",
      },
    };
    await expect(runCheck(request)).resolves.toMatchObject({
      rankCheck: { costCents: 0.3 },
      usageRecorded: true,
    });
    expect(mocks.fetchRank).toHaveBeenCalledWith(expect.objectContaining({ credentials }));
    expect(mocks.attribution).toHaveBeenCalledWith(attribution.context, undefined, "hosted");
    expect(finish).toHaveBeenCalledOnce();
  });

  it("holds every read a Credits check may make and reserves one read per attempt", async () => {
    vi.stubEnv("SCHEDULER_DRIVER", "none");
    mocks.connection.mockResolvedValue({
      credentialSource: "hosted",
      projectId: "project_1",
      provider: "dataforseo",
    });
    mocks.startExecution.mockResolvedValue({
      credentials: {},
      started: true,
      costCents: 0.8,
      quantity: 2,
      lastRequestCostCents: 0.4,
      finish: vi.fn(),
    });
    await runCheck(input(provider));
    expect(mocks.startExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        // Default depth is 100: ten result pages plus the surcharge page, held twice.
        // The captured definition forces restoration on, so the off path is covered on rankCheckMaxReads.
        estimatedCostCents: "4.4000",
        estimatedQuantity: "2.000000",
        attemptEstimate: { costCents: "2.2", quantity: "1.000000" },
      }),
    );
    vi.unstubAllEnvs();
  });

  it("holds the one-page price when the project turns restoration off", async () => {
    vi.stubEnv("SCHEDULER_DRIVER", "none");
    mocks.connection.mockResolvedValue({
      credentialSource: "hosted",
      projectId: "project_1",
      provider: "dataforseo",
    });
    mocks.startExecution.mockResolvedValue({
      credentials: {},
      started: true,
      costCents: 2,
      quantity: 1,
      lastRequestCostCents: 2,
      finish: vi.fn(),
    });
    await runCheck({ ...input(provider), restoreAlteredSerpResults: false });
    expect(mocks.startExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        estimatedCostCents: "2",
        estimatedQuantity: "1.000000",
        attemptEstimate: { costCents: "2", quantity: "1.000000" },
      }),
    );
    vi.unstubAllEnvs();
  });

  it.each([
    [0.3, 0.3, 0.3],
    [0, 0, 0],
    [1.2, 0, 1.2],
    [0, 1.5, 1.5],
  ])(
    "reports the measured hosted cost %s on a failed response so fallback can refuse a second purchase",
    async (costCents, lastRequestCostCents, chargedCents) => {
      mocks.connection.mockResolvedValue({
        credentialSource: "hosted",
        projectId: "project_1",
        provider: "dataforseo",
      });
      mocks.startExecution.mockResolvedValue({
        credentials: { login: "hosted", password: "hosted-secret" },
        started: true,
        costCents,
        lastRequestCostCents,
        quantity: 1,
        finish: vi.fn(),
      });
      mocks.fetchRank.mockRejectedValue(new Error("Partial SERP result."));
      const request = {
        ...input(provider),
        connection: { ...input(provider).connection, credentialSource: "hosted" },
      };
      await expect(runCheck(request)).rejects.toMatchObject({
        name: "RankCheckRunnerError",
        code: "provider_failed",
        chargedCents,
      });
    },
  );

  it.each([
    [0, null],
    [1.2, null],
    [null, 1.5],
  ])(
    "refuses fallback when hosted cost or debit is unresolved (%s, %s)",
    async (costCents, lastRequestCostCents) => {
      mocks.connection.mockResolvedValue({
        credentialSource: "hosted",
        projectId: "project_1",
        provider: "dataforseo",
      });
      mocks.startExecution.mockResolvedValue({
        credentials: { login: "hosted", password: "hosted-secret" },
        started: true,
        costCents,
        lastRequestCostCents,
        quantity: 1,
        finish: vi.fn(),
      });
      mocks.fetchRank.mockRejectedValue(new Error("Partial SERP result."));
      await expect(
        runCheck({
          ...input(provider),
          connection: { ...input(provider).connection, credentialSource: "hosted" },
        }),
      ).rejects.toMatchObject({ name: "ProviderUsagePersistenceError" });
    },
  );

  it("refuses an unavailable hosted deployment before provider I/O or own decryption", async () => {
    mocks.connection.mockResolvedValue({
      credentialSource: "hosted",
      projectId: "project_1",
      provider: "dataforseo",
    });
    mocks.startExecution.mockResolvedValue(null);
    const request = input(provider);
    request.connection.credentials = { login: "ignored", password: "ignored" };
    await expect(runCheck(request)).rejects.toMatchObject({
      name: "ProviderUsagePersistenceError",
    });
    expect(mocks.startExecution).toHaveBeenCalledOnce();
    expect(mocks.fetchRank).not.toHaveBeenCalled();
  });
});
