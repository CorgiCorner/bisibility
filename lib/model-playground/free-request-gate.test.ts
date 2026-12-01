import type { Prisma } from "@/lib/generated/prisma/client";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { catalogFixture, context } from "@/lib/providers/model/anthropic/fixtures.test-support";
import { ModelCatalogCache } from "@/lib/providers/model/catalog-cache";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { peekModelCatalog, resolveModelConnection } from "./connection-resolution";
import { input } from "./contract-fixtures.test-support";
import { launchModelPlayground } from "./launch";
import { ModelAdmissionRefusal } from "./payment";
import { resolveModelPaymentContext } from "./preview";
import { assertModelRequestAccess } from "./request-access";
import type { ModelPlaygroundRuntime } from "./runtime-contract";

// Catalog discovery and launch: an account without request access sends no catalog probe and no
// run, whatever funds the column, while cached catalogs stay readable and paid accounts proceed.

const gate = vi.hoisted(() => ({ request: vi.fn(), inTransaction: vi.fn() }));
vi.mock("@/lib/operations/access-extension", () => ({
  assertRequestAccess: gate.request,
  assertRequestAccessInTransaction: gate.inTransaction,
}));
vi.mock("@/lib/providers/crypto", async (original) => ({
  ...(await original<typeof import("@/lib/providers/crypto")>()),
  decryptProviderCredentials: () => ({ apiKey: context().apiKey }),
}));
const limits = vi.hoisted(() => ({ consume: vi.fn() }));
vi.mock("@/lib/providers/rate-limit", () => ({ consumeProviderLimit: limits.consume }));

const free = () => new OperationAccessDeniedError({ reason: "activation_required" });
const row = {
  id: "internal",
  provider: "anthropic",
  kind: "model",
  credentialSource: "own",
  enabled: true,
  status: "connected",
  credentialsEncrypted: "fixture-envelope",
};
const tx = { $queryRaw: vi.fn(async () => [row]) } as unknown as Prisma.TransactionClient;
const db = { $transaction: async (work: (client: typeof tx) => unknown) => work(tx) } as Parameters<
  typeof resolveModelConnection
>[0];
const request = {
  providerId: "anthropic" as const,
  connectionId: "conn_aaaaaaaaaaaaaaaaaaaaaaaa" as const,
};
const network = vi.fn(
  async () =>
    new Response(JSON.stringify(catalogFixture()), {
      headers: { "content-type": "application/json" },
    }),
);

beforeEach(() => {
  vi.clearAllMocks();
  gate.request.mockResolvedValue(undefined);
  gate.inTransaction.mockResolvedValue(undefined);
  limits.consume.mockResolvedValue({ success: true });
  row.credentialsEncrypted = crypto.randomUUID();
  vi.stubGlobal("fetch", network);
});

describe("native model catalog discovery", () => {
  test("a cache miss without request access is refused before the rate limit or any metadata request", async () => {
    gate.request.mockRejectedValue(free());
    await expect(
      resolveModelConnection(db, "project", request, { cache: new ModelCatalogCache() }),
    ).rejects.toEqual(new ModelAdmissionRefusal("activation_required"));
    expect(gate.request).toHaveBeenCalledExactlyOnceWith("project");
    expect(limits.consume).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  });

  test("a cached catalog is served to an account without request access without a provider request", async () => {
    const cache = new ModelCatalogCache();
    const loaded = await resolveModelConnection(db, "project", request, { cache });
    expect(network).toHaveBeenCalledOnce();
    gate.request.mockRejectedValue(free());
    const cached = await resolveModelConnection(db, "project", request, { cache });
    expect(cached.catalog).toEqual(loaded.catalog);
    expect(network).toHaveBeenCalledOnce();
    expect(await peekModelCatalog(db, "project", request, { cache })).toEqual(loaded.catalog);
  });

  test("a paid or trial account loads the catalog exactly as before", async () => {
    const resolved = await resolveModelConnection(db, "project", request, {
      cache: new ModelCatalogCache(),
    });
    expect(resolved.catalog.models.length).toBeGreaterThan(0);
    expect(gate.request).toHaveBeenCalledExactlyOnceWith("project");
    expect(limits.consume).toHaveBeenCalled();
    expect(network).toHaveBeenCalledOnce();
  });
});

describe("model playground launch", () => {
  const access = {
    actorId: "actor",
    projectId: "project",
    principal: "owner",
    namespace: "fixture",
  };
  function runtime() {
    const transaction = vi.fn(async (work: (client: typeof tx) => unknown) => work(tx));
    const resolve = vi.fn();
    const value = {
      db: { $transaction: transaction },
      authorize: vi.fn(async () => access),
      resolve,
    } as unknown as ModelPlaygroundRuntime;
    return { value, transaction, resolve };
  }

  test("launch refuses an account without request access before reading the quote, a catalog or a model", async () => {
    gate.request.mockRejectedValue(free());
    const { value, transaction, resolve } = runtime();
    await expect(launchModelPlayground(value, { previewId: "x" })).resolves.toEqual({
      kind: "activation_required",
      message: "Activate a paid plan to run this action.",
    });
    expect(gate.request).toHaveBeenCalledExactlyOnceWith("project");
    expect(transaction).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  });

  test("a paid launch passes the gate and continues to the usual request checks", async () => {
    const { value } = runtime();
    await expect(launchModelPlayground(value, { previewId: "x" })).resolves.toMatchObject({
      kind: "invalid_request",
      reason: "validation_failed",
    });
    expect(gate.request).toHaveBeenCalledExactlyOnceWith("project");
  });

  test("an unexpected gate failure is reported as a run that was not created", async () => {
    gate.request.mockRejectedValue(new Error("database unavailable"));
    const { value } = runtime();
    await expect(launchModelPlayground(value, {})).resolves.toMatchObject({
      kind: "run_not_created",
    });
  });

  test("preview, admission and the dispatch fence refuse an account without request access in their own transaction", async () => {
    gate.inTransaction.mockRejectedValue(free());
    const { value } = runtime();
    const read = vi.fn();
    const scoped = { $queryRaw: read } as unknown as Prisma.TransactionClient;
    await expect(
      resolveModelPaymentContext(value, scoped, access, input(), new Map()),
    ).rejects.toEqual(new ModelAdmissionRefusal("activation_required"));
    expect(gate.inTransaction).toHaveBeenCalledExactlyOnceWith(scoped, "project");
    expect(read).not.toHaveBeenCalled();
  });

  test("a paid payment context passes the gate and reads the live budget", async () => {
    const { value } = runtime();
    const read = vi.fn(async () => []);
    const scoped = { $queryRaw: read } as unknown as Prisma.TransactionClient;
    await expect(
      resolveModelPaymentContext(value, scoped, access, { version: 1 }, new Map()),
    ).rejects.toEqual(new ModelAdmissionRefusal("configuration_changed"));
    expect(gate.inTransaction).toHaveBeenCalledExactlyOnceWith(scoped, "project");
  });
});

describe("the model request gate", () => {
  test("translates only the activation refusal and lets other failures through", async () => {
    gate.request.mockRejectedValueOnce(free());
    await expect(assertModelRequestAccess("project")).rejects.toEqual(
      new ModelAdmissionRefusal("activation_required"),
    );
    const failure = new Error("database unavailable");
    gate.request.mockRejectedValueOnce(failure);
    await expect(assertModelRequestAccess("project")).rejects.toBe(failure);
    const denial = new OperationAccessDeniedError({ subscriptionRequired: true });
    gate.inTransaction.mockRejectedValueOnce(denial);
    await expect(assertModelRequestAccess("project", tx)).rejects.toBe(denial);
    await expect(assertModelRequestAccess("project")).resolves.toBeUndefined();
  });
});
