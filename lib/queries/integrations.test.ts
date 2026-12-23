import { encryptSecret } from "@/lib/providers/crypto";
import * as registry from "@/lib/providers/model/registry";
import { getModelProvider, registerModelProvider } from "@/lib/providers/model/registry";
import { NATIVE_MODEL_PROVIDERS } from "@/lib/providers/model/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getIntegrationCategories, getIntegrationsView, isProviderConnected } from "./integrations";

const mocks = vi.hoisted(() => ({
  recovery: vi.fn(),
  compareIdentity: vi.fn(),
  pageSpeed: vi.fn(),
  deploymentConfig: vi.fn(),
  liveness: vi.fn(),
  observability: vi.fn(),
  prisma: {
    $queryRaw: vi.fn(),
    operationalRun: { findMany: vi.fn() },
    searchAnalyticsImport: { findUnique: vi.fn() },
    searchAnalyticsRequestUsage: { findFirst: vi.fn(), findMany: vi.fn() },
    searchAnalyticsSyncPartition: { findMany: vi.fn() },
    searchInsightsPropertyRegistry: { findFirst: vi.fn() },
    projectDefaults: { findUnique: vi.fn() },
    providerConnection: {
      count: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
  project: {
    domain: "example.com",
    id: "project_1",
    name: "Example",
    ownerId: "user_1",
    publicId: "prj_1",
  },
  requireReadableProject: vi.fn(),
  getRequestProjectDefaults: vi.fn(),
  queue: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/integrations/provider-recovery/read", () => ({
  readConnectionRecovery: mocks.recovery,
}));
vi.mock("@/lib/pagespeed/credentials", () => ({
  resolvePageSpeedCredentials: mocks.pageSpeed,
}));
vi.mock("@/lib/ops/liveness", () => ({ getWorkerLivenessDetails: mocks.liveness }));
vi.mock("@/lib/ops/worker-temporal-identity", () => ({
  compareWorkerTemporalIdentity: mocks.compareIdentity,
}));
vi.mock("@/lib/search-insights/queries/import-queue", () => ({
  readSearchImportQueueFacts: mocks.queue,
}));
vi.mock("@/lib/search-insights/queries/import-observability-db", () => ({
  readImportObservability: mocks.observability,
}));
vi.mock("@/lib/temporal/deployment-config", () => ({
  temporalDeploymentConfig: mocks.deploymentConfig,
}));
vi.mock("./_auth", () => ({ requireReadableProject: mocks.requireReadableProject }));
vi.mock("./workspace-request-data", () => ({
  getRequestProjectDefaults: mocks.getRequestProjectDefaults,
}));

function connection(overrides: Record<string, unknown>) {
  return {
    credentialSource: "own",
    rates:
      overrides.costPerCheckCents === null
        ? []
        : [{ feature: "rank_check", amountCents: overrides.costPerCheckCents ?? 0.01 }],
    credentialsEncrypted: null,
    enabled: true,
    id: `connection_${String(overrides.provider ?? "serpapi")}`,
    kind: "serp",
    lastUsedAt: null,
    priority: 100,
    provider: "serpapi",
    status: "connected",
    updatedAt: new Date("2026-06-28T10:00:00.000Z"),
    ...overrides,
  };
}

const now = new Date("2026-06-28T12:00:00.000Z");
const secretsKey = (byte: number) => Buffer.alloc(32, byte).toString("base64");
const temporalDeployment = {
  alertDeliveryTaskQueue: "alert-deliveries",
  namespace: "default",
  taskQueue: "rank-checks",
};
const workerLiveness = { ...temporalDeployment, status: "ok" as const };
const selectorFacts = {
  importCoverage: { completed: 37, total: 488 },
  consecutiveDays: 28,
  deepHistoryMonths: { completed: 0, target: 16 },
  lastActivityAt: null,
  lastProbeAt: null,
  qualifyingDays: 28,
  readyThrough: {
    d1: { current: false, previous: false },
    d7: { current: false, previous: false },
    d28: { current: false, previous: false },
    d90: { current: false, previous: false },
  },
  stall: {
    expectedBatchMs: 30 * 60_000,
    expectedDayMs: 3 * 60_000,
    nextRequestInMs: 0,
    silenceMs: 0,
    thresholdMs: 45 * 60_000,
  },
  targetDays: 28,
};

describe("integration queries", () => {
  it.each(NATIVE_MODEL_PROVIDERS)(
    "%s starts registered and remains lazy when replaced",
    async (id) => {
      mocks.prisma.providerConnection.findMany.mockResolvedValue([]);
      const listing = async () =>
        (await getIntegrationCategories("project_1", { now }))
          .find((category) => category.id === "model")
          ?.providers.find((provider) => provider.id === id);
      expect(await listing()).toMatchObject({
        status: "ready",
        meta: [{ labelKey: "state", valueKey: "ready" }],
      });
      const original = await getModelProvider(id);
      const load = vi.fn();
      const unregister = registerModelProvider(id, load);
      try {
        expect(await listing()).toMatchObject({
          status: "ready",
          meta: [{ labelKey: "state", valueKey: "ready" }],
        });
        expect(load).not.toHaveBeenCalled();
      } finally {
        unregister();
        if (original) registerModelProvider(id, async () => original);
      }
    },
  );
  it.each(NATIVE_MODEL_PROVIDERS)(
    "%s retains an unregistered connection identity for removal",
    async (id) => {
      mocks.prisma.providerConnection.findMany.mockResolvedValue([
        connection({ provider: id, kind: "model", publicId: "conn_a00000000000000000000000" }),
      ]);
      const registration = vi
        .spyOn(registry, "isModelProviderRegistered")
        .mockImplementation(() => false);
      const provider = (await getIntegrationCategories("project_1", { now }))
        .find((category) => category.id === "model")
        ?.providers.find((item) => item.id === id);
      expect(provider).toMatchObject({
        status: "planned",
        connectionId: "conn_a00000000000000000000000",
      });
      expect(provider?.secondaryAction).toBeUndefined();
      registration.mockRestore();
    },
  );
  it("lists the four model connections with masked keys and no analytics or rank controls", async () => {
    vi.stubEnv("BISIBILITY_SECRETS_KEY", secretsKey(5));
    const canary = "fixture-model-projection-canary";
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        provider: "openai",
        kind: "model",
        publicId: "conn_a00000000000000000000000",
        credentialsEncrypted: encryptSecret(JSON.stringify({ apiKey: canary })),
      }),
    ]);
    const original = await getModelProvider("openai");
    const unregister = registerModelProvider("openai", vi.fn());
    let categories: Awaited<ReturnType<typeof getIntegrationCategories>>;
    try {
      categories = await getIntegrationCategories("project_1", { now });
    } finally {
      unregister();
      if (original) registerModelProvider("openai", async () => original);
    }
    const category = categories.find((item) => item.id === "model");
    expect(category?.providers.map((item) => item.id)).toEqual([
      "openai",
      "anthropic",
      "openrouter",
      "vercel_ai_gateway",
    ]);
    const provider = category?.providers[0];
    expect(provider).toMatchObject({
      kind: "model",
      hasStoredCredentials: true,
      status: "connected",
      description: "OpenAI API connection. Billed by your provider.",
      neverSynced: undefined,
      primary: undefined,
    });
    expect(provider?.drawer).toMatchObject({
      activities: [],
      envHint: undefined,
      defaults: { endpoint: "", login: "", secret: "" },
      credentialFields: [{ name: "secret", type: "password", placeholder: "••••••••" }],
    });
    expect(provider?.meta).toEqual([{ labelKey: "state", valueKey: "enabled" }]);
    expect(JSON.stringify(categories)).not.toContain(canary);
    expect(JSON.stringify(categories)).not.toContain("apiKey");
  });

  afterEach(() => vi.unstubAllEnvs());

  beforeEach(() => {
    mocks.recovery.mockResolvedValue(null);
    vi.clearAllMocks();
    mocks.requireReadableProject.mockResolvedValue({ project: mocks.project });
    mocks.getRequestProjectDefaults.mockResolvedValue({ timezone: "Europe/Madrid" });
    mocks.prisma.providerConnection.count.mockResolvedValue(2);
    mocks.prisma.operationalRun.findMany.mockResolvedValue([]);
    mocks.prisma.searchInsightsPropertyRegistry.findFirst.mockResolvedValue(null);
    mocks.prisma.projectDefaults.findUnique.mockResolvedValue(null);
    mocks.prisma.searchAnalyticsImport.findUnique.mockResolvedValue(null);
    mocks.prisma.searchAnalyticsRequestUsage.findFirst.mockResolvedValue(null);
    mocks.prisma.searchAnalyticsRequestUsage.findMany.mockResolvedValue([]);
    mocks.prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue([]);
    mocks.prisma.$queryRaw.mockResolvedValue([]);
    mocks.compareIdentity.mockReturnValue({ detail: "identities match", status: "match" });
    mocks.deploymentConfig.mockReturnValue(temporalDeployment);
    mocks.liveness.mockResolvedValue(workerLiveness);
    mocks.observability.mockResolvedValue(selectorFacts);
    mocks.queue.mockResolvedValue({});
  });

  it("reports a hosted connection with a retained key without exposing its inactive identity", async () => {
    vi.stubEnv("BISIBILITY_SECRETS_KEY", secretsKey(5));
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        provider: "dataforseo",
        credentialSource: "hosted",
        credentialsEncrypted: encryptSecret(
          JSON.stringify({ login: "inactive@example.com", password: "inactive" }),
        ),
      }),
    ]);
    const categories = await getIntegrationCategories("project_1", { now });
    const provider = categories
      .flatMap((category) => category.providers)
      .find((item) => item.id === "dataforseo");
    expect(provider).toMatchObject({
      credentialSource: "hosted",
      hasStoredCredentials: true,
      status: "connected",
      credentialIssue: undefined,
      secondaryAction: undefined,
    });
    expect(provider?.drawer.defaults.login).toBe("");
    expect(JSON.stringify(provider)).not.toContain("inactive");
  });

  it("loads connected providers from ProviderConnection rows in priority order", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({ priority: 0, provider: "serpapi" }),
      connection({ enabled: false, priority: 20, provider: "dataforseo" }),
    ]);

    const categories = await getIntegrationCategories("prj_1");
    const serpProviders = categories.find((category) => category.id === "serp")?.providers ?? [];

    expect(mocks.prisma.providerConnection.findMany).toHaveBeenCalledWith({
      include: {
        rates: { where: { feature: "rank_check" }, select: { amountCents: true, feature: true } },
      },
      orderBy: [{ priority: "asc" }, { provider: "asc" }],
      where: { projectId: "project_1" },
    });
    expect(serpProviders.map((provider) => provider.id)).toEqual(["serpapi", "dataforseo"]);
    expect(serpProviders[0]).toMatchObject({
      primary: true,
      priority: 0,
      secondaryAction: "Test",
      status: "connected",
    });
    expect(serpProviders[1]).toMatchObject({
      enabled: false,
      priority: 20,
      status: "connected",
    });
  });

  it("exposes the ready domain rating integration to every project", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([]);

    const categories = await getIntegrationCategories("prj_1", { now });

    expect(categories.map((category) => category.id)).toEqual([
      "serp",
      "analytics",
      "enrichment",
      "model",
    ]);
    expect(categories.find((category) => category.id === "enrichment")?.providers).toEqual([
      expect.objectContaining({ id: "ahrefs", status: "ready" }),
    ]);
  });

  it.each([
    ["included when the deployment supplies access", { source: "hosted" }, true],
    ["not included with an own key", { source: "own" }, undefined],
    ["not included without any access", null, undefined],
  ])("shows PageSpeed as %s", async (_case, credentials, included) => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([]);
    mocks.pageSpeed.mockResolvedValueOnce(credentials);

    const providers = (await getIntegrationCategories("prj_1", { now })).flatMap(
      (category) => category.providers,
    );

    expect(providers.find((item) => item.id === "pagespeed")?.included).toBe(included);
    expect(providers.filter((item) => item.id !== "pagespeed" && item.included)).toEqual([]);
  });

  it("does not assign an own-key source to an unconfigured provider catalog entry", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([]);
    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories
      .flatMap((category) => category.providers)
      .find((item) => item.id === "dataforseo");
    expect(provider?.connectionId).toBeUndefined();
    expect(provider?.credentialSource).toBeUndefined();
  });

  it("prefills the stored SERP login while keeping the password out of the view", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        credentialsEncrypted: encryptSecret(
          JSON.stringify({ login: "dfs-user@example.com", password: "dfs-secret" }),
        ),
        priority: 7,
        provider: "dataforseo",
      }),
    ]);

    const categories = await getIntegrationCategories("prj_1");
    const provider = categories[0].providers[0];

    expect(provider.drawer.defaults).toMatchObject({
      costPerCheck: 0.0001,
      login: "dfs-user@example.com",
      secret: "",
    });
    expect(provider.drawer.defaults).not.toHaveProperty("enabled");
    expect(provider.drawer.defaults).not.toHaveProperty("primary");
    expect(provider.drawer.defaults).not.toHaveProperty("priority");
    expect(provider).toMatchObject({ enabled: true, primary: true, priority: 7 });
    expect(provider.meta).toContainEqual({ labelKey: "account", value: "dfs-user@example.com" });
    expect(provider.meta.map((row) => row.labelKey)).not.toContain("fallbackPriority");
    expect(provider.meta.map((row) => row.labelKey)).not.toContain("estProviderCost");
    expect(JSON.stringify(provider)).not.toContain("dfs-secret");
  });

  it("keeps an unset provider rate blank in the drawer", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({ costPerCheckCents: null, provider: "dataforseo" }),
    ]);

    const categories = await getIntegrationCategories("prj_1");
    const provider = categories[0].providers[0];

    expect(provider.drawer.defaults.costPerCheck).toBeUndefined();
  });

  it("marks secret fields as saved only for connected providers", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        credentialsEncrypted: encryptSecret(
          JSON.stringify({ login: "dfs-user@example.com", password: "dfs-secret" }),
        ),
        provider: "dataforseo",
      }),
    ]);

    const categories = await getIntegrationCategories("prj_1");
    const [dataforseo, serpapi] = categories[0].providers;

    const connectedSecret = dataforseo.drawer.credentialFields.find(
      (field) => field.name === "secret",
    );
    expect(connectedSecret?.placeholder).toBe("••••••••");
    expect(connectedSecret?.description).toContain("Leave blank to keep");

    const disconnectedSecret = serpapi.drawer.credentialFields.find(
      (field) => field.name === "secret",
    );
    expect(disconnectedSecret?.placeholder).toBe("Your private API key");
    expect(disconnectedSecret?.description).toBeUndefined();
  });

  it("returns non-secret analytics source identity while keeping tokens masked", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        credentialsEncrypted: encryptSecret(
          JSON.stringify({
            apiKey: "secret-token",
            endpoint: "https://stats.example.com",
            login: "example.com",
          }),
        ),
        kind: "analytics",
        provider: "plausible",
      }),
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "analytics")?.providers[0];

    expect(provider?.drawer.defaults).toMatchObject({
      endpoint: "https://stats.example.com",
      login: "example.com",
      secret: "",
    });
    expect(provider?.meta).toContainEqual({ labelKey: "siteDomain", value: "example.com" });
    expect(provider?.meta).toContainEqual({
      labelKey: "apiService",
      value: "https://stats.example.com",
    });
    expect(provider?.meta.map((row) => row.labelKey)).not.toContain("billing");
    expect(JSON.stringify(provider)).not.toContain("secret-token");
  });

  it("marks an enabled analytics connection as never synced until its first successful import", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        kind: "analytics",
        lastUsedAt: null,
        provider: "plausible",
      }),
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "analytics")?.providers[0];

    expect(provider).toMatchObject({
      enabled: true,
      id: "plausible",
      neverSynced: true,
      status: "connected",
    });
    expect(provider?.meta).toContainEqual({ labelKey: "lastSync", valueKey: "never" });
  });

  it("loads durable Search Console progress independently from traffic sync", async () => {
    const searchImportProgress = selectorFacts.importCoverage;
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({ id: "connection_gsc", kind: "analytics", provider: "gsc" }),
    ]);
    mocks.prisma.searchInsightsPropertyRegistry.findFirst.mockResolvedValue({
      propertyKey: "sc-domain:example.com",
    });
    mocks.prisma.projectDefaults.findUnique.mockResolvedValue({
      searchSyncImportMonths: 3,
      searchSyncPace: "gentle",
    });
    mocks.prisma.searchAnalyticsImport.findUnique.mockResolvedValue({
      createdAt: new Date("2026-06-20T00:00:00.000Z"),
      daysTotal: 488,
      earliestTargetDate: new Date("2025-03-01T00:00:00.000Z"),
      id: "import_1",
      lastError: null,
      lastProbeAt: new Date("2026-07-28T11:00:00.000Z"),
      newestFinalizedDate: new Date("2026-07-28T00:00:00.000Z"),
      pauseStartedAt: null,
      pausedReason: null,
      plannedRetentionMonths: 16,
      state: "running",
    });
    mocks.prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue(
      Array.from({ length: 37 }, (_, index) =>
        ["query", "page", "query,page"].map((dimensions) => ({
          date: new Date(Date.UTC(2026, 6, 28 - index)),
          dimensions,
          fetchedAt: new Date("2026-07-28T11:00:00.000Z"),
        })),
      ).flat(),
    );

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "analytics")?.providers[0];

    expect(provider?.consumerStatuses).toEqual({
      searchModule: {
        detail: "example.com",
        state: "backfill_running",
        summary: expect.stringMatching(
          new RegExp(
            `^Importing · ${searchImportProgress.completed} of ${searchImportProgress.total} finalized days are imported\\. ·`,
          ),
        ),
      },
      trafficEnrichment: { state: "never_synced", summary: "Never synced" },
    });
    expect(provider?.meta).toEqual([]);
    expect(mocks.prisma.searchInsightsPropertyRegistry.findFirst).toHaveBeenCalledWith({
      select: { propertyKey: true },
      where: { projectId: "project_1", status: "active" },
    });
    expect(mocks.prisma.projectDefaults.findUnique).toHaveBeenCalledWith({
      where: { projectId: "project_1" },
    });
    expect(mocks.observability).toHaveBeenCalledWith(
      expect.objectContaining({
        plannedRetentionMonths: 3,
        projectId: "project_1",
        property: "sc-domain:example.com",
        requestSetsPerHour: 21,
      }),
    );
    expect(mocks.queue).toHaveBeenCalledWith({
      createdAt: new Date("2026-06-20T00:00:00.000Z"),
      id: "import_1",
      projectId: "project_1",
      state: "running",
    });
    expect(mocks.compareIdentity).toHaveBeenCalledWith(temporalDeployment, workerLiveness);
  });

  it("surfaces the latest consecutive traffic-sync failure streak", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({ id: "connection_gsc", kind: "analytics", provider: "gsc" }),
    ]);
    mocks.prisma.operationalRun.findMany.mockResolvedValue([
      {
        connectionId: "connection_gsc",
        errorClass: "provider_5xx",
        startedAt: new Date("2026-06-28T11:30:00.000Z"),
        status: "failed",
      },
      {
        connectionId: "connection_gsc",
        errorClass: "network",
        startedAt: new Date("2026-06-28T10:30:00.000Z"),
        status: "failed",
      },
      {
        connectionId: "connection_gsc",
        errorClass: null,
        startedAt: new Date("2026-06-28T09:30:00.000Z"),
        status: "succeeded_with_data",
      },
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "analytics")?.providers[0];

    expect(provider?.neverSynced).toBeUndefined();
    expect(provider?.syncFailure).toEqual({
      consecutiveFailures: 2,
      errorClass: "provider_5xx",
      since: "2026-06-28T10:30:00.000Z",
    });
  });

  it("keeps provider state and failures for legacy credential placeholders", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        costPerCheckCents: 1.55,
        credentialsEncrypted: "sha256:redacted-dataforseo-credentials",
        id: "connection_dataforseo",
        priority: 0,
        provider: "dataforseo",
      }),
      connection({
        credentialsEncrypted: "legacy-redacted-gsc-credentials",
        id: "connection_gsc",
        kind: "analytics",
        provider: "gsc",
      }),
    ]);
    mocks.prisma.operationalRun.findMany.mockResolvedValue([
      {
        connectionId: "connection_gsc",
        errorClass: null,
        startedAt: new Date("2026-06-28T11:30:00.000Z"),
        status: "failed",
      },
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const dataforseo = categories.find((category) => category.id === "serp")?.providers[0];
    const gsc = categories.find((category) => category.id === "analytics")?.providers[0];

    expect(dataforseo).toMatchObject({
      credentialIssue: undefined,
      drawer: { defaults: { costPerCheck: 0.0155, locationKey: "US", login: "", secret: "" } },
      primary: true,
      status: "connected",
    });
    expect(gsc).toMatchObject({
      credentialIssue: undefined,
      drawer: { defaults: { locationKey: "US", login: "", secret: "" } },
      status: "connected",
      syncFailure: {
        consecutiveFailures: 1,
        errorClass: "unknown",
        since: "2026-06-28T11:30:00.000Z",
      },
    });
    expect(JSON.stringify(categories)).not.toContain("redacted");
  });

  it("starts the displayed failure streak at the latest reconnect sync request", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        id: "connection_plausible",
        kind: "analytics",
        provider: "plausible",
        firstSyncRequestedAt: new Date("2026-06-28T11:45:00.000Z"),
      }),
    ]);
    const oldFailure = {
      connectionId: "connection_plausible",
      errorClass: "auth",
      startedAt: new Date("2026-06-28T11:30:00.000Z"),
      status: "failed",
    };
    mocks.prisma.operationalRun.findMany.mockResolvedValue([oldFailure]);
    const read = async () =>
      (await getIntegrationCategories("prj_1", { now }))
        .find((category) => category.id === "analytics")
        ?.providers.find((provider) => provider.id === "plausible");
    expect((await read())?.syncFailure).toBeUndefined();
    mocks.prisma.operationalRun.findMany.mockResolvedValue([
      { ...oldFailure, startedAt: new Date("2026-06-28T11:50:00.000Z") },
      oldFailure,
    ]);
    expect((await read())?.syncFailure).toEqual({
      consecutiveFailures: 1,
      errorClass: "auth",
      since: "2026-06-28T11:50:00.000Z",
    });
  });

  it("surfaces unreadable current ciphertext without changing connection status", async () => {
    vi.stubEnv("BISIBILITY_SECRETS_KEY", secretsKey(1));
    const credentialsEncrypted = encryptSecret(JSON.stringify({ login: "dfs-user@example.com" }));
    vi.stubEnv("BISIBILITY_SECRETS_KEY", secretsKey(2));
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({ credentialsEncrypted, provider: "dataforseo" }),
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "serp")?.providers[0];

    expect(provider).toMatchObject({
      credentialIssue: "unreadable",
      drawer: { defaults: { locationKey: "US", login: "", secret: "" } },
      status: "connected",
    });
  });

  it("shows the canonical Google id for legacy bare-domain GSC connections", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        credentialsEncrypted: encryptSecret(
          JSON.stringify({ apiKey: "secret-token", login: "example.com" }),
        ),
        kind: "analytics",
        provider: "gsc",
      }),
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "analytics")?.providers[0];

    expect(provider?.drawer.defaults.login).toBe("sc-domain:example.com");
    expect(provider?.meta).toEqual([]);
    expect(JSON.stringify(provider)).not.toContain("secret-token");
  });

  it("counts only connected rows for the empty state", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([]);

    const view = await getIntegrationsView("prj_1", { now });

    expect(mocks.prisma.providerConnection.count).toHaveBeenCalledWith({
      where: { projectId: "project_1", status: "connected" },
    });
    expect(view.connectionCount).toBe(2);
    expect(view.timeZone).toBe("Europe/Madrid");
  });

  it("surfaces a Google connection that needs reauthorization", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        credentialsEncrypted: encryptSecret(
          JSON.stringify({ apiKey: "revoked-token", login: "sc-domain:example.com" }),
        ),
        kind: "analytics",
        provider: "gsc",
        status: "needs_reauth",
      }),
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "analytics")?.providers[0];

    expect(provider).toMatchObject({
      enabled: true,
      id: "gsc",
      secondaryAction: undefined,
      status: "needs_reauth",
    });
    expect(JSON.stringify(provider)).not.toContain("revoked-token");
  });

  it("names a lost property grant as the reason a connection stopped", async () => {
    const gsc = (overrides: Record<string, unknown> = {}) =>
      connection({
        id: "connection_gsc",
        kind: "analytics",
        provider: "gsc",
        status: "needs_reauth",
        ...overrides,
      });
    const permissionFailure = {
      connectionId: "connection_gsc",
      errorClass: "config_invalid",
      meta: { googleCode: "forbidden", googleReason: "permission", httpStatus: 403 },
      startedAt: new Date("2026-06-28T10:30:00.000Z"),
      status: "failed",
    };
    mocks.prisma.operationalRun.findMany.mockResolvedValue([
      {
        connectionId: "connection_gsc",
        errorClass: null,
        meta: { rowsFetched: 0 },
        startedAt: new Date("2026-06-28T11:30:00.000Z"),
        status: "skipped_needs_reauth",
      },
      permissionFailure,
    ]);
    const read = async () =>
      (await getIntegrationCategories("prj_1", { now })).find(
        (category) => category.id === "analytics",
      )?.providers[0];

    mocks.prisma.providerConnection.findMany.mockResolvedValue([gsc()]);
    expect(await read()).toMatchObject({ reauthReason: "permission", status: "needs_reauth" });

    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      gsc({ firstSyncRequestedAt: new Date("2026-06-28T11:00:00.000Z") }),
    ]);
    expect((await read())?.reauthReason).toBeUndefined();

    mocks.prisma.providerConnection.findMany.mockResolvedValue([gsc({ status: "connected" })]);
    mocks.prisma.operationalRun.findMany.mockResolvedValue([permissionFailure]);
    expect((await read())?.reauthReason).toBeUndefined();
  });

  it("routes pending Google OAuth setup only to its GA4 provider", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([]);
    const googleOAuth = {
      properties: [
        {
          kind: "ga4" as const,
          label: "bisibility (123456789)",
          permissionLevel: "CorgiCorner",
          value: "123456789",
        },
      ],
      provider: "ga4" as const,
    };

    const categories = await getIntegrationCategories("prj_1", { googleOAuth, now });
    const providers = categories.find((category) => category.id === "analytics")?.providers ?? [];

    expect(providers.find((provider) => provider.id === "ga4")?.drawer.googleOAuth).toEqual(
      googleOAuth,
    );
    expect(providers.find((provider) => provider.id === "gsc")?.drawer.googleOAuth).toBeUndefined();
  });

  it("formats provider ages from the page-provided clock", async () => {
    mocks.prisma.providerConnection.findMany.mockResolvedValue([
      connection({
        lastUsedAt: new Date("2026-06-28T10:00:00.000Z"),
        provider: "dataforseo",
        updatedAt: new Date("2026-06-28T09:00:00.000Z"),
      }),
    ]);

    const categories = await getIntegrationCategories("prj_1", { now });
    const provider = categories.find((category) => category.id === "serp")?.providers[0];

    expect(provider?.meta).toContainEqual({
      labelKey: "lastRankCheck",
      relativeTo: now.toISOString(),
      valueAt: "2026-06-28T10:00:00.000Z",
    });
    expect(provider?.drawer.activities).toContainEqual({
      labelKey: "connectionUpdated",
      relativeTo: now.toISOString(),
      valueAt: "2026-06-28T09:00:00.000Z",
    });
  });

  it.each([
    [{ enabled: true, status: "connected" }, true],
    [{ enabled: false, status: "connected" }, false],
    [{ enabled: true, status: "ready" }, false],
    [null, false],
  ])("reports the effective provider connection state", async (connectionState, expected) => {
    mocks.prisma.providerConnection.findUnique.mockResolvedValue(connectionState);

    await expect(isProviderConnected("prj_1", "gsc")).resolves.toBe(expected);
    expect(mocks.prisma.providerConnection.findUnique).toHaveBeenCalledWith({
      select: { enabled: true, status: true },
      where: { projectId_provider: { projectId: "project_1", provider: "gsc" } },
    });
  });
});

it("temporary loader replacements preserve all four server registrations", async () => {
  mocks.prisma.providerConnection.findMany.mockResolvedValue([]);
  const models = (await getIntegrationCategories("project_1", { now })).find(
    (c) => c.id === "model",
  );
  expect(models?.providers.map((p) => p.status)).toEqual(["ready", "ready", "ready", "ready"]);
});
