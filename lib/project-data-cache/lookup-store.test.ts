import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  deleteMany: vi.fn(),
  isLocked: vi.fn(),
  anyLocked: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    providerLookupCache: {
      findMany: mocks.findMany,
      findFirst: mocks.findFirst,
      deleteMany: mocks.deleteMany,
    },
  },
}));
vi.mock("@/lib/provider-lookups/cache", () => ({
  isProviderLookupLocked: mocks.isLocked,
  anyProviderLookupLocked: mocks.anyLocked,
}));

import {
  listLookupDataCache,
  removeLookupDataCache,
  removeStoredLookupCopies,
} from "./lookup-store";

const key = "kr:v2:projectA:connection:shoes:Poland:pl:related:100:0";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
  mocks.deleteMany.mockResolvedValue({ count: 0 });
  mocks.isLocked.mockResolvedValue(false);
  mocks.anyLocked.mockResolvedValue(false);
});

describe("postgres lookup data cache store", () => {
  it("never allows another project, catalog, or arbitrary token to be removed", async () => {
    mocks.findFirst.mockResolvedValue(null);
    for (const invalid of ["invalid", "dbl:missing", "dbl:foreign_row", "../bad"]) {
      expect(await removeLookupDataCache("projectA", invalid)).toBe("invalid");
    }
    mocks.findFirst.mockResolvedValue({
      id: "row_catalog",
      key: "ai-catalog:v1:projectA:c",
    });
    expect(await removeLookupDataCache("projectA", "dbl:row_catalog")).toBe("invalid");
    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it("retains running results and never deletes while a lock is active", async () => {
    mocks.findFirst.mockResolvedValue({ id: "row_1", key });
    mocks.isLocked.mockResolvedValueOnce(true);
    expect(await removeLookupDataCache("projectA", "dbl:row_1")).toBe("busy");
    expect(mocks.isLocked).toHaveBeenCalledWith(key);
    expect(mocks.deleteMany).not.toHaveBeenCalled();

    mocks.isLocked.mockResolvedValueOnce(false);
    expect(await removeLookupDataCache("projectA", "dbl:row_1")).toBe("removed");
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { id: "row_1", projectId: "projectA" },
    });
  });

  it("lists only this project's lookup entries with effective expiry and cursor pagination", async () => {
    const now = Date.now();
    const rows = Array.from({ length: 26 }, (_, index) => ({
      id: `row_${String(index).padStart(2, "0")}`,
      key: index === 0 ? key : `kr:v2:projectA:connection:shoes${index}:Poland:pl:related:100:0`,
      value: { fetchedAt: new Date(now).toISOString(), rows: ["private rows not returned"] },
      storedAt: new Date(now),
      expiresAt: new Date(now + 3600000),
    }));
    mocks.findMany.mockResolvedValueOnce(rows);
    const result = await listLookupDataCache("projectA", "0", 3600);
    // Rows without a module predate the column and must stay listed.
    expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({
      OR: [{ module: null }, { module: { not: "domain_ranks" } }],
      projectId: "projectA",
    });
    expect(result).toMatchObject({
      available: true,
      cursor: "row_24",
    });
    expect(result.entries).toHaveLength(25);
    expect(result.entries[0]).toMatchObject({
      token: "dbl:row_00",
      keyword: "shoes",
      source: "related",
      country: "Poland",
      language: "pl",
    });
    expect(JSON.stringify(result)).not.toContain("private rows");
  });

  it("reports unavailable cleanly when Postgres read or delete fails", async () => {
    mocks.findMany.mockRejectedValueOnce(new Error("offline"));
    expect(await listLookupDataCache("projectA", "row_7", null)).toEqual({
      available: false,
      entries: [],
      cursor: "row_7",
    });

    mocks.findFirst.mockRejectedValueOnce(new Error("offline"));
    expect(await removeLookupDataCache("projectA", "dbl:row_1")).toBe("unavailable");
  });

  it("uses storedAt for timestamp-less entries without inventing a later expiry", async () => {
    const storedAt = new Date(Date.now() - 1800 * 1000);
    mocks.findMany.mockResolvedValueOnce([
      {
        id: "row_legacy",
        key,
        value: { rows: [] },
        storedAt,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    ]);
    const page = await listLookupDataCache("projectA", "0", 3600);
    expect(page.entries).toHaveLength(1);
    expect(page.entries[0]?.expiresAt).toBe(
      new Date(storedAt.getTime() + 3600 * 1000).toISOString(),
    );
  });

  it("invalidates only the selected domain overview market and scope and checks overview lock", async () => {
    const selected = "do:v1:projectA:dataforseo:overview:example.com:root:2616:pl";
    const history = selected.replace(":overview:", ":history:");
    const otherMarket = selected.replace(":2616:pl", ":2840:en");
    const otherScope = selected.replace(":root:", ":subdomain:");
    mocks.findMany.mockResolvedValueOnce([
      { id: "r_h", key: history },
      { id: "r_other", key: otherMarket },
      { id: "r_sub", key: otherScope },
    ]);
    mocks.anyLocked.mockResolvedValueOnce(true);
    expect(
      await removeStoredLookupCopies("projectA", {
        module: "domain_overview",
        target: "example.com",
        provider: "dataforseo",
        scope: "root",
        locationCode: 2616,
        languageCode: "pl",
      }),
    ).toBe("busy");
    expect(mocks.anyLocked).toHaveBeenCalledWith([history, selected]);
    expect(mocks.deleteMany).not.toHaveBeenCalled();

    mocks.findMany.mockResolvedValueOnce([{ id: "r_h", key: history }]);
    mocks.anyLocked.mockResolvedValueOnce(false);
    expect(
      await removeStoredLookupCopies("projectA", {
        module: "domain_overview",
        target: "example.com",
        provider: "dataforseo",
        scope: "root",
        locationCode: 2616,
        languageCode: "pl",
      }),
    ).toBe("removed");
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["r_h"] }, projectId: "projectA" },
    });
  });

  it("checks backlink lock keys for all limits and removes legacy rows", async () => {
    const selectedKeys = [100, 300, 500, 1000].map(
      (limit) => `bl:v3:projectA:dataforseo:example.com:site:1:as_is:${limit}`,
    );
    expect(
      await removeStoredLookupCopies("projectA", {
        module: "backlinks",
        target: "example.com",
        provider: "dataforseo",
        scope: "site",
        includeSubdomains: true,
        mode: "as_is",
      }),
    ).toBe("removed");
    expect(mocks.anyLocked).toHaveBeenCalledWith(selectedKeys);
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { projectId: "projectA", key: { in: selectedKeys } },
    });
  });

  it("invalidates mixed-case language copies against normalized stored identity", async () => {
    const historyKey = "do:v1:projectA:dataforseo:history:example.com:root:2840:zh-TW";
    mocks.findMany.mockResolvedValueOnce([{ id: "r_zh", key: historyKey }]);
    expect(
      await removeStoredLookupCopies("projectA", {
        module: "domain_overview",
        target: "example.com",
        provider: "dataforseo",
        scope: "root",
        locationCode: 2840,
        languageCode: "zh-tw",
      }),
    ).toBe("removed");
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["r_zh"] }, projectId: "projectA" },
    });
  });

  it("lists engine answers and removes them only within the owning project", async () => {
    const engineKey = `ai:v3-engines:projectA:connection:prompt_explorer:${"a".repeat(64)}`;
    mocks.findMany.mockResolvedValueOnce([
      {
        id: "r_eng",
        key: engineKey,
        value: { fetchedAt: new Date().toISOString(), reportId: "agr_engine" },
        storedAt: new Date(),
        expiresAt: new Date(Date.now() + 3000 * 1000),
      },
    ]);
    const page = await listLookupDataCache("projectA", "0", 3600);
    expect(page.entries).toEqual([
      expect.objectContaining({
        token: "dbl:r_eng",
        module: "prompt_explorer",
        reportRef: "agr_engine",
      }),
    ]);

    mocks.findFirst.mockResolvedValueOnce({ id: "r_eng", key: engineKey });
    expect(await removeLookupDataCache("projectA", "dbl:r_eng")).toBe("removed");

    mocks.findFirst.mockResolvedValueOnce(null);
    expect(await removeLookupDataCache("projectB", "dbl:r_eng")).toBe("invalid");
  });

  it("lists project prompt-research pointers and purges both pointer and shared row atomically", async () => {
    const hash = "b".repeat(64);
    const shared = `ai:prompt-research-v2:${hash}`;
    const index = `ai:prompt-research-project-v2:projectA:${hash}`;
    const future = new Date(Date.now() + 3000 * 1000);
    mocks.findMany
      .mockResolvedValueOnce([
        {
          id: "r_ptr",
          key: index,
          value: {
            fetchedAt: new Date().toISOString(),
            keyword: "tools",
            reportId: "agr_research",
          },
          storedAt: new Date(),
          expiresAt: future,
        },
      ])
      .mockResolvedValueOnce([{ key: shared, expiresAt: future }]);
    const page = await listLookupDataCache("projectA", "0", 3600);
    expect(page.entries).toEqual([
      expect.objectContaining({
        token: "dbl:r_ptr",
        module: "prompt_research",
        keyword: "tools",
        reportRef: "agr_research",
      }),
    ]);

    mocks.findFirst.mockResolvedValue({ id: "r_ptr", key: index });
    mocks.isLocked.mockResolvedValueOnce(true);
    expect(await removeLookupDataCache("projectA", "dbl:r_ptr")).toBe("busy");
    expect(mocks.isLocked).toHaveBeenCalledWith(shared);

    mocks.isLocked.mockResolvedValueOnce(false);
    expect(await removeLookupDataCache("projectA", "dbl:r_ptr")).toBe("removed");
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { key: { in: [index, shared] } },
    });

    mocks.findMany
      .mockResolvedValueOnce([
        {
          id: "r_ptr",
          key: index,
          value: {
            fetchedAt: new Date().toISOString(),
            keyword: "tools",
            reportId: "agr_research",
          },
          storedAt: new Date(),
          expiresAt: future,
        },
      ])
      .mockResolvedValueOnce([]);
    expect((await listLookupDataCache("projectA", "0", 3600)).entries).toEqual([]);
  });

  it("lists and removes organic competitor discovery comp:v1 cache entries", async () => {
    const compKey = "comp:v1:projectA:dataforseo:acme.com:2616:pl:25";
    const future = new Date(Date.now() + 3600 * 1000);
    mocks.findMany.mockResolvedValueOnce([
      {
        expiresAt: future,
        id: "r_comp",
        key: compKey,
        storedAt: new Date(),
        value: { fetchedAt: new Date().toISOString(), rows: [] },
      },
    ]);

    const page = await listLookupDataCache("projectA", "0", 3600);
    expect(page.entries).toEqual([
      expect.objectContaining({
        country: "2616",
        keyword: "acme.com",
        language: "pl",
        module: "domain_overview",
        source: "overview",
        token: "dbl:r_comp",
      }),
    ]);

    mocks.findFirst.mockResolvedValueOnce({ id: "r_comp", key: compKey });
    expect(await removeLookupDataCache("projectA", "dbl:r_comp")).toBe("removed");
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { id: "r_comp", projectId: "projectA" },
    });
  });
});
