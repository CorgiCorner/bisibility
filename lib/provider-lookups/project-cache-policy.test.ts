import { describe, expect, it, vi } from "vitest";
import {
  projectCacheEntryCurrent,
  projectCacheTtl,
  withProjectCachePolicy,
} from "./project-cache-policy";

vi.mock("server-only", () => ({}));
describe("project research cache lifetime", () => {
  it("isolates concurrent projects and restores defaults after each request", async () => {
    const [first, second] = await Promise.all([
      withProjectCachePolicy(3600, async () => {
        await Promise.resolve();
        return projectCacheTtl(43200);
      }),
      withProjectCachePolicy(86400, async () => {
        await Promise.resolve();
        return projectCacheTtl(43200);
      }),
    ]);
    expect([first, second, projectCacheTtl(43200)]).toEqual([3600, 86400, 43200]);
  });
  it("expires old results after shortening lifetime without expiring catalog entries", () => {
    const now = Date.parse("2026-10-16T12:00:00Z");
    withProjectCachePolicy(3600, () => {
      expect(
        projectCacheEntryCurrent(
          "kr:v2:p:c:seed:Poland:pl:related:100:0",
          { fetchedAt: "2026-10-16T10:00:00Z" },
          now,
        ),
      ).toBe(false);
      expect(
        projectCacheEntryCurrent("km:v1:p:c:PL:0:hash", { fetchedAt: "2026-10-16T11:30:00Z" }, now),
      ).toBe(true);
      expect(projectCacheEntryCurrent("ai-catalog:v1:p:c", {}, now)).toBe(true);
      expect(projectCacheEntryCurrent("kr:v2:p:c", {}, now)).toBe(true);
    });
  });
});

it("keeps per-project TTL branches independent from the module's stored expiry", async () => {
  const { projectCacheFreshness, unpackProjectCache } = await import("./project-cache-policy");
  const now = new Date("2026-10-16T12:00:00Z");
  expect(projectCacheFreshness(now).OR).toContainEqual({
    project: { lookupCacheTtlSeconds: null },
    fetchedAt: { gt: new Date("2026-10-16T00:00:00Z") },
  });
  expect(projectCacheFreshness(now).OR).toContainEqual({
    project: { lookupCacheTtlSeconds: 3600 },
    fetchedAt: { gt: new Date("2026-10-16T11:00:00Z") },
  });
  expect(
    unpackProjectCache({
      data: { fetchedAt: "2026-10-16T10:00:00Z" },
    }).storedAt,
  ).toBe(Date.parse("2026-10-16T10:00:00Z"));
});

it("expires engine answers when the project shortens its cache window", () => {
  withProjectCachePolicy(3600, () => {
    expect(
      projectCacheEntryCurrent(
        "ai:v3-engines:p:c:prompt_explorer:hash",
        { fetchedAt: "2026-10-16T10:00:00Z" },
        Date.parse("2026-10-16T12:00:00Z"),
      ),
    ).toBe(false);
  });
});

it("applies current project policy to shared keyword research evidence", () => {
  const key = `ai:prompt-research-v2:${"a".repeat(64)}`;
  const now = Date.parse("2026-10-24T12:00:00Z");
  const value = { result: { fetchedAt: "2026-10-24T10:00:00Z" } };
  expect(withProjectCachePolicy(3600, () => projectCacheEntryCurrent(key, value, now))).toBe(false);
  expect(withProjectCachePolicy(43200, () => projectCacheEntryCurrent(key, value, now))).toBe(true);
  expect(withProjectCachePolicy(null, () => projectCacheEntryCurrent(key, value, now))).toBe(true);
  expect(
    projectCacheEntryCurrent(key, { result: { fetchedAt: "2026-10-23T20:00:00Z" } }, now),
  ).toBe(false);
});

it("recognizes comp:v1 discovery cache keys under project policy", () => {
  const key = "comp:v1:projectA:dataforseo:acme.com:2616:pl:25";
  const now = Date.parse("2026-10-24T12:00:00Z");
  expect(
    withProjectCachePolicy(3600, () =>
      projectCacheEntryCurrent(key, { fetchedAt: "2026-10-24T10:00:00Z" }, now),
    ),
  ).toBe(false);
  expect(
    withProjectCachePolicy(43200, () =>
      projectCacheEntryCurrent(key, { fetchedAt: "2026-10-24T10:00:00Z" }, now),
    ),
  ).toBe(true);
});

it("keeps domain ranks for 30 days unless the project asks for a shorter lifetime", () => {
  const key = "dr:v1:projectA:connection:example.com";
  const now = Date.parse("2026-12-21T12:00:00Z");
  const current = (ttl: number | null, fetchedAt: string) =>
    withProjectCachePolicy(ttl, () => projectCacheEntryCurrent(key, { fetchedAt, rank: 1 }, now));
  expect(current(null, "2026-11-22T12:00:00Z")).toBe(true);
  expect(current(null, "2026-11-20T12:00:00Z")).toBe(false);
  expect(current(3600, "2026-12-21T10:00:00Z")).toBe(false);
});
