import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ credentials: vi.fn(), pages: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { projectPage: { findMany: mocks.pages } } }));
vi.mock("./credentials", () => ({ resolvePageSpeedCredentials: mocks.credentials }));

import { readCoreWebVitalsCard } from "./read";

const input = {
  domain: "example.com",
  pages: [{ url: "https://example.com/docs" }],
  projectId: "project_1",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.pages.mockResolvedValue([]);
});

describe("Core Web Vitals card", () => {
  it.each(["own", "hosted"])("is connected with %s access", async (source) => {
    mocks.credentials.mockResolvedValue({ source });
    const card = await readCoreWebVitalsCard(input);
    expect(card.connected).toBe(true);
    expect(card.mobile.rows.map((row) => row.path)).toEqual(["/docs"]);
  });

  it("asks for a connection without any access", async () => {
    mocks.credentials.mockResolvedValue(null);
    expect((await readCoreWebVitalsCard(input)).connected).toBe(false);
    expect(mocks.pages).not.toHaveBeenCalled();
  });
});
