import type { Prisma } from "@/lib/generated/prisma/client";
import { queuedRankTaskPayload } from "@/lib/providers/serp/dataforseo-queued-payload";
import { dataForSeoRankRequest } from "@/lib/providers/serp/dataforseo-rank-request";
import { beforeEach, expect, test, vi } from "vitest";
import { nativeProviderCatalog } from "./catalog-source";
import { loadNativeRankContexts } from "./native-rank-context";
import { loadNativeRankRequestCosts, nativeRankRequestDescriptor } from "./native-rank-request";

const measured = vi.hoisted(() => vi.fn());
vi.mock("./native-price-query", () => ({ loadNativeMeasuredPrice: measured }));
const connection = {
  id: "connection",
  provider: "dataforseo",
  credentialSource: "own",
  credentialsEncrypted: "encrypted",
};
function database(amount?: string) {
  return {
    providerConnection: {
      findUnique: vi.fn().mockResolvedValue({
        ...connection,
        projectId: "project",
        project: { ownerId: "owner" },
        enabled: true,
        status: "connected",
        rates: amount === undefined ? [] : [{ amountCents: amount }],
      }),
    },
    $queryRaw: vi.fn(),
  } as unknown as Pick<Prisma.TransactionClient, "providerConnection" | "$queryRaw">;
}
beforeEach(() => {
  measured.mockReset();
  vi.setSystemTime(new Date("2026-10-11T12:00:00Z"));
});

test("prices the actual keyword modifier and queued priority as separate variants", async () => {
  expect(
    await loadNativeRankRequestCosts(database(), connection, [
      { keyword: "plain", depth: 10 },
      { keyword: "site:example.com", depth: 10 },
      { keyword: "plain", depth: 10, priority: "normal" },
      { keyword: "plain", depth: 10, priority: "high" },
    ]),
    // One page plus the fixed poisoned-result surcharge page; operators multiply both by five.
  ).toEqual([0.4, 2, 0.12, 0.24]);
  expect(measured).toHaveBeenCalledTimes(4);
});

test("prices one page when restoration is off, including a project that stores off", async () => {
  const off = { restoreAlteredSerpResults: false };
  expect(
    await loadNativeRankRequestCosts(database(), connection, [
      { keyword: "plain", depth: 10, ...off },
      { keyword: "site:example.com", depth: 10, ...off },
      { keyword: "plain", depth: 10, priority: "normal", ...off },
      { keyword: "plain", depth: 10, priority: "high", ...off },
    ]),
  ).toEqual([0.2, 1, 0.06, 0.12]);
  const storedOff = database();
  vi.mocked(storedOff.providerConnection.findUnique).mockResolvedValue({
    ...connection,
    projectId: "project",
    project: { ownerId: "owner", restoreAlteredSerpResults: false },
    enabled: true,
    status: "connected",
    rates: [],
  } as never);
  expect(
    await loadNativeRankRequestCosts(storedOff, connection, [{ keyword: "plain", depth: 10 }]),
  ).toEqual([0.2]);
});

test("adds the surcharge once per task, not once per page", async () => {
  expect(
    await loadNativeRankRequestCosts(database(), connection, [
      { keyword: "plain", depth: 20 },
      { keyword: "plain", depth: 100 },
      { keyword: "plain", depth: 100, priority: "normal" },
      { keyword: "plain", depth: 100, priority: "high" },
    ]),
  ).toEqual([0.6, 2.2, 0.66, 1.32]);
});

const wireLocation = {
  gl: "us",
  hl: "en",
  primaryGeoCode: 2840,
  primaryGeoName: "United States",
  secondaryGeoName: "United States",
};
test.each([
  { depth: 10, stopOnMatch: true },
  { depth: 20, stopOnMatch: false },
  { depth: 100, stopOnMatch: true },
] as const)(
  "the quoted variant has the pricing options of the task the transport sends: %j",
  ({ depth, stopOnMatch }) => {
    const input = {
      depth,
      device: "desktop" as const,
      domain: "example.com",
      keyword: "rank tracker",
      location: wireLocation,
      stopOnMatch,
    };
    const live = dataForSeoRankRequest(input as never);
    const sentLive = nativeProviderCatalog.match("dataforseo", {
      method: live.method,
      url: live.url,
      body: JSON.parse(live.body),
    });
    if (sentLive.operation === "unknown") throw new Error("The live rank task is not priced");
    const quotedLive = nativeRankRequestDescriptor("dataforseo", { keyword: input.keyword, depth });
    expect(sentLive.options).toEqual({ depth: String(depth), resolvePoisoned: "true" });
    if (quotedLive.matched.operation === "unknown") throw new Error("The live quote is not priced");
    expect(quotedLive.matched.options).toEqual(sentLive.options);
    for (const priority of ["normal", "high"] as const) {
      const task = queuedRankTaskPayload(
        { ...input, attribution: { tag: "app=bisibility" } } as never,
        priority,
      );
      const sent = nativeProviderCatalog.match("dataforseo", {
        method: "POST",
        url: "https://api.dataforseo.com/v3/serp/google/organic/task_post",
        body: [task],
      });
      if (sent.operation === "unknown") throw new Error("The queued rank task is not priced");
      const quoted = nativeRankRequestDescriptor("dataforseo", {
        keyword: input.keyword,
        depth,
        priority,
      });
      expect(sent.options).toEqual({ depth: String(depth), priority, resolvePoisoned: "true" });
      if (quoted.matched.operation === "unknown") throw new Error("The queued quote is not priced");
      expect(quoted.matched.options).toEqual(sent.options);
    }
  },
);

test("reuses a quote only when the extracted pricing options are identical", async () => {
  measured.mockImplementation(async (_db, _binding, _operation, options) =>
    options.operatorCount
      ? undefined
      : {
          quantity: { unit: "cents", value: 725n, scale: 3 },
          samples: 5,
          basis: "call",
          checkedAt: new Date().toISOString(),
        },
  );
  expect(
    await loadNativeRankRequestCosts(database(), connection, [
      { keyword: "one", depth: 10 },
      { keyword: "two", depth: 10 },
      { keyword: "site:example.com", depth: 10 },
    ]),
  ).toEqual([0.725, 0.725, 2]);
  expect(measured).toHaveBeenCalledTimes(2);
});

test.each(["0", "3"])("manual price %s retains the catalog floor for modifiers", async (amount) => {
  expect(
    await loadNativeRankRequestCosts(database(amount), connection, [
      { keyword: "plain", depth: 100 },
      { keyword: "site:example.com", depth: 100 },
    ]),
  ).toEqual([Number(amount), Math.max(Number(amount), 11)]);
  expect(measured).not.toHaveBeenCalled();
});

test("deployment-owned prices remain with their separate authority", async () => {
  const db = database();
  expect(
    await loadNativeRankRequestCosts(db, { ...connection, credentialSource: "hosted" }, []),
  ).toBeUndefined();
  expect(db.providerConnection.findUnique).not.toHaveBeenCalled();
});

test("credential drift stops a request quote", async () => {
  await expect(
    loadNativeRankRequestCosts(
      database(),
      {
        ...connection,
        credentialsEncrypted: "old-credential",
      },
      [{ keyword: "plain", depth: 10 }],
    ),
  ).rejects.toThrow("binding changed");
});

test.each([
  { enabled: false, status: "connected" },
  { enabled: true, status: "error" },
])("unavailable connections have no rank request quote: %j", async (availability) => {
  const db = database();
  vi.mocked(db.providerConnection.findUnique).mockResolvedValue({
    ...connection,
    projectId: "project",
    project: { ownerId: "owner" },
    rates: [],
    ...availability,
  } as never);
  expect(
    await loadNativeRankRequestCosts(db, connection, [{ keyword: "plain", depth: 10 }]),
  ).toEqual([null]);
  expect(measured).not.toHaveBeenCalled();
});

test("search depth contexts preserve the exact manual total", async () => {
  const search = { ...connection, provider: "serpapi" };
  const current = {
    ...search,
    projectId: "project",
    project: { ownerId: "owner" },
    enabled: true,
    status: "connected",
    rates: [{ amountCents: "0.7" }],
  };
  const db = database("0.7");
  vi.mocked(db.providerConnection.findUnique).mockResolvedValue(current as never);
  db.providerConnection.findMany = vi.fn().mockResolvedValue([current]);
  const contexts = await loadNativeRankContexts(db, [connection.id], new Date());
  expect(contexts.get(connection.id)?.centsByDepth[100]).toBe(0.7);
});

test.each([undefined, "0", "3", "0.7"])(
  "search run quotes retain the per-check budget value %s",
  async (amount) => {
    const search = { ...connection, provider: "serpapi" };
    const db = database(amount);
    vi.mocked(db.providerConnection.findUnique).mockResolvedValue({
      ...search,
      projectId: "project",
      project: { ownerId: "owner" },
      enabled: true,
      status: "connected",
      rates: amount === undefined ? [] : [{ amountCents: amount }],
    } as never);
    expect(
      await loadNativeRankRequestCosts(db, search, [
        { keyword: "plain", depth: 10 },
        { keyword: "plain", depth: 100 },
      ]),
    ).toEqual(amount === undefined ? [1, 10] : [Number(amount), Number(amount)]);
    expect(measured).not.toHaveBeenCalled();
  },
);
