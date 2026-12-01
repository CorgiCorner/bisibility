import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  hasSpend: vi.fn(),
  items: vi.fn(),
  projects: vi.fn(),
  scope: vi.fn(),
  spend: vi.fn(),
  suggest: vi.fn(),
}));

vi.mock("@/lib/queries/_auth", () => ({ getQueryActor: mocks.actor }));
vi.mock("@/lib/actions/_shared", () => ({ requireProjectScope: mocks.scope }));
vi.mock("@/lib/metering/usage-read", () => ({
  hasConfirmedProviderSpend: mocks.hasSpend,
  monthlySpendCents: mocks.spend,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    costItem: { findMany: mocks.items },
    project: { findMany: mocks.projects },
  },
}));
vi.mock("./suggest-link-extension", () => ({ suggestToolHref: mocks.suggest }));

import { readUsageCosts } from "./read";

const actor = {
  id: "user_1",
  memberships: [{ projectId: "project_1", role: "owner" as const }],
};

describe("usage cost reader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.actor.mockResolvedValue(actor);
    mocks.scope.mockResolvedValue({
      id: "project_1",
      ownerId: "user_1",
      publicId: "prj_example",
      writeMode: "active",
    });
    mocks.items.mockResolvedValue([]);
    mocks.projects.mockResolvedValue([
      { id: "project_1", name: "Example", publicId: "prj_example", writeMode: "active" },
    ]);
    mocks.hasSpend.mockResolvedValue(false);
    mocks.spend.mockResolvedValue(0);
  });

  it("passes the suggest link through", async () => {
    mocks.suggest.mockReturnValue("/tools/suggest");
    await expect(readUsageCosts("prj_example")).resolves.toMatchObject({
      suggestHref: "/tools/suggest",
    });
  });

  it("passes an absent suggest link through", async () => {
    mocks.suggest.mockReturnValue(null);
    const view = await readUsageCosts("prj_example");
    expect(view.suggestHref).toBeNull();
    expect(view).not.toHaveProperty("hasCostHistory");
    expect(mocks.hasSpend).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "returns provider history %s for an empty month",
    async (hasCostHistory) => {
      mocks.hasSpend.mockResolvedValue(hasCostHistory);

      const view = await readUsageCosts("prj_example", { includeCostHistory: true });

      expect(view.hasCostHistory).toBe(hasCostHistory);
      expect(view.tiles.seo).toEqual([]);
      expect(mocks.hasSpend).toHaveBeenCalledExactlyOnceWith("project_1");
    },
  );

  it("counts an older manual item outside the presented month without reading provider history", async () => {
    mocks.items.mockResolvedValue([
      {
        amountMinor: 500,
        billing: "one_off",
        catalogKey: null,
        currency: "USD",
        endedOn: null,
        kind: "custom",
        name: "Earlier audit",
        planLabel: "",
        priceChanges: [],
        projects: [
          {
            basisPoints: null,
            project: { id: "project_1", name: "Example", publicId: "prj_example" },
          },
        ],
        publicId: "cst_audit",
        split: "equal",
        startedOn: new Date("2020-01-01T00:00:00Z"),
      },
    ]);

    const view = await readUsageCosts("prj_example", { includeCostHistory: true });

    expect(view).toMatchObject({ hasCostHistory: true, rows: [], tiles: { seo: [] } });
    expect(mocks.items).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerId: "user_1", projects: { some: { projectId: "project_1" } } },
      }),
    );
    expect(mocks.hasSpend).not.toHaveBeenCalled();
  });

  it("uses positive monthly provider spend without reading provider history", async () => {
    mocks.spend.mockResolvedValue(125);

    const view = await readUsageCosts("prj_example", { includeCostHistory: true });

    expect(view.hasCostHistory).toBe(true);
    expect(view.tiles.seo).toEqual([{ currency: "USD", minor: 125 }]);
    expect(mocks.spend).toHaveBeenCalledExactlyOnceWith("project_1");
    expect(mocks.hasSpend).not.toHaveBeenCalled();
  });

  it("reads neither costs nor provider history when project authorization fails", async () => {
    mocks.scope.mockRejectedValueOnce(new Error("denied"));

    await expect(readUsageCosts("prj_example", { includeCostHistory: true })).rejects.toThrow(
      "denied",
    );
    expect(mocks.items).not.toHaveBeenCalled();
    expect(mocks.spend).not.toHaveBeenCalled();
    expect(mocks.hasSpend).not.toHaveBeenCalled();
  });
});
