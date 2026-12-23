import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id-resources";
import { loadRankMovers } from "./rank-movers";

const now = new Date("2026-12-22T12:00:00.000Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const tag = randomUUID().slice(0, 8);
let ownerId: string;
let projectId: string;
const locations: Record<string, string> = {};

type Check = {
  at: Date;
  completeness?: string;
  depth?: number;
  position: number | null;
  status?: string;
};

async function location(country: string) {
  const row = await prisma.location.create({
    data: {
      canonicalKey: `${country}-${tag}`,
      countryCode: country,
      displayName: country,
      gl: country.toLowerCase(),
      hl: "en",
      kind: "country",
      languageCode: "en",
      languageLabel: "English",
      primaryGeoName: country,
      secondaryGeoName: country,
    },
  });
  locations[country] = row.id;
}

async function keyword(
  text: string,
  checks: Check[],
  options: { archived?: boolean; country?: string; device?: "desktop" | "mobile" } = {},
) {
  const country = options.country ?? "US";
  const row = await prisma.keyword.create({
    data: {
      archivedAt: options.archived ? now : null,
      device: options.device ?? "desktop",
      location: country,
      locationId: locations[country] ?? "",
      projectId,
      publicId: makePublicId("kw"),
      text,
    },
  });
  for (const check of checks) {
    const id = randomUUID();
    await prisma.rankCheck.create({
      data: {
        checkedAt: check.at,
        id,
        keywordId: row.id,
        position: check.position,
        provider: "test",
        publicId: makePublicId("check"),
        requestedDepth: check.depth ?? 100,
        status: check.status ?? "completed",
      },
    });
    if (check.completeness) {
      await prisma.observationRun.create({
        data: {
          completeness: check.completeness,
          configuredScope: {},
          engine: "google",
          executedAt: check.at,
          projectId,
          provider: "test",
          rankCheckId: id,
          requestPolicy: { depth: check.depth ?? 100 },
          surface: "web_serp",
        },
      });
    }
  }
}

const load = (
  periodDays: number,
  extra: { device?: string; limit?: number; locationKey?: string } = {},
) => loadRankMovers({ limit: 10, now, periodDays, projectId, ...extra });

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: { email: `movers-${tag}@example.com`, name: "Owner", publicId: makePublicId("usr") },
  });
  ownerId = owner.id;
  const project = await prisma.project.create({
    data: { domain: "example.com", name: "Example", ownerId, publicId: makePublicId("prj") },
  });
  projectId = project.id;
  await location("US");
  await location("DE");
});

afterAll(async () => {
  await prisma.project.deleteMany({ where: { ownerId } });
  await prisma.location.deleteMany({ where: { id: { in: Object.values(locations) } } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
});

describe("rank movers on PostgreSQL", () => {
  it("compares the newest check with the newest one from before each period", async () => {
    await keyword("up", [
      { at: daysAgo(91), position: 50 },
      { at: daysAgo(29), position: 20 },
      { at: daysAgo(8), position: 9 },
      { at: daysAgo(1), position: 4 },
      { at: daysAgo(0.5), position: 99, status: "failed" },
    ]);
    await keyword("down", [
      { at: daysAgo(7), position: 3 },
      { at: daysAgo(1), position: 12 },
    ]);
    await keyword("same", [
      { at: daysAgo(9), position: 5 },
      { at: daysAgo(1), position: 5 },
    ]);
    const week = await load(7);
    expect(week).toMatchObject({ comparedCount: 3, downCount: 1, upCount: 1 });
    expect(week.gains).toMatchObject([
      { fromPosition: 9, keyword: "up", movement: "up", toPosition: 4 },
    ]);
    expect(week.drops).toMatchObject([
      { fromPosition: 3, keyword: "down", movement: "down", toPosition: 12 },
    ]);
    expect((await load(28)).gains[0]?.fromPosition).toBe(20);
    expect((await load(90)).gains[0]?.fromPosition).toBe(50);
  });

  it("leaves out archived keywords, ones without a new check and very old baselines", async () => {
    await keyword(
      "archived",
      [
        { at: daysAgo(8), position: 1 },
        { at: daysAgo(1), position: 90 },
      ],
      {
        archived: true,
      },
    );
    await keyword("stopped", [
      { at: daysAgo(20), position: 1 },
      { at: daysAgo(8), position: 90 },
    ]);
    await keyword("ancient", [
      { at: daysAgo(60), position: 1 },
      { at: daysAgo(1), position: 90 },
    ]);
    expect(await load(7)).toMatchObject({ comparedCount: 3, downCount: 1, upCount: 1 });
  });

  it("reports a lost position only when the check read far enough", async () => {
    const before = { at: daysAgo(8), position: 15 };
    await keyword("left", [before, { at: daysAgo(1), completeness: "complete", position: null }]);
    await keyword("unread", [before, { at: daysAgo(1), completeness: "unknown", position: null }]);
    await keyword("legacy", [before, { at: daysAgo(1), position: null }]);
    await keyword("shallow", [
      before,
      { at: daysAgo(1), completeness: "complete", depth: 10, position: null },
    ]);
    await keyword("entered", [
      { at: daysAgo(8), completeness: "complete", position: null },
      { at: daysAgo(1), position: 30 },
    ]);
    const week = await load(7);
    expect(week.drops.map(({ keyword: text, movement }) => [text, movement])).toEqual([
      ["left", "left"],
      ["down", "down"],
    ]);
    expect(week.gains.map(({ keyword: text, movement }) => [text, movement])).toEqual([
      ["entered", "entered"],
      ["up", "up"],
    ]);
  });

  it("filters by market and device, and caps each list but not the counts", async () => {
    const checks = [
      { at: daysAgo(8), position: 30 },
      { at: daysAgo(1), position: 2 },
    ];
    await keyword("german", checks, { country: "DE", device: "mobile" });
    const german = await load(7, { device: "mobile", locationKey: `DE-${tag}` });
    expect(german).toMatchObject({
      comparedCount: 1,
      gains: [{ countryCode: "DE", keyword: "german" }],
    });
    const capped = await load(7, { limit: 1 });
    expect(capped.gains).toHaveLength(1);
    expect(capped.upCount).toBe(3);
    expect(await load(7, { locationKey: "FR" })).toEqual({
      comparedCount: 0,
      downCount: 0,
      drops: [],
      gains: [],
      upCount: 0,
    });
  });
});
