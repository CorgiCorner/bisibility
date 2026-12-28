import { beforeEach, expect, it, vi } from "vitest";
import { getNotificationFeedForScope } from "../feed";
import { checkSummaryCopyRenderer } from "./copy";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { notification: { findMany: mocks.findMany, count: mocks.count } },
}));
vi.mock("../incident-copy", () => ({
  incidentCopyRenderer: async () => () => {
    throw new TypeError("unreadable payload");
  },
}));
vi.mock("@/lib/queries/account", () => ({
  getLocalePreferenceForUser: vi.fn().mockResolvedValue({ locale: "en" }),
}));

// The exact instants from CorgiCorner/bisibility#13: the run ended before its only check.
const reversed = {
  kind: "manual",
  windowStart: "2026-12-26T22:12:12.640Z",
  windowEnd: "2026-12-26T22:12:12.510Z",
  counts: { failed: 1 },
  linkedIncidentIds: [],
};
const row = {
  title: "manual_run_summary",
  body: null,
  payload: reversed,
  type: "manual_run_summary",
  version: 1,
  withdrawnAt: null,
  createdAt: new Date("2026-12-26T22:12:13Z"),
  readAt: null,
  publicId: "ntf_abcdefghijklmnopqrstuvwx",
  project: { publicId: "prj_abcdefghijklmnopqrstuvwx", name: "Fixture", domain: "example.com" },
};
const scope = { activeProjectId: "project", userId: "user" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.count.mockResolvedValue(1);
});

it("renders the feed when a manual run summary has a reversed window", async () => {
  mocks.findMany.mockResolvedValue([row]);
  const feed = await getNotificationFeedForScope(scope, { limit: 1, locale: "en" });
  expect(feed.items[0]).toMatchObject({ title: "Manual check summary", body: "1 failed" });
});

it.each([
  ["reversed", reversed.windowStart, reversed.windowEnd],
  ["empty", reversed.windowEnd, reversed.windowEnd],
  ["unreadable", "not-a-date", reversed.windowEnd],
])("renders a scheduled summary with a %s window", async (_name, windowStart, windowEnd) => {
  const render = await checkSummaryCopyRenderer("en");
  const copy = render("scheduled_window_summary", { ...reversed, windowStart, windowEnd });
  expect(copy.title).toBe("Scheduled checks: ? UTC");
  expect(copy.body).toBe("1 failed");
});

it("keeps the other notifications when one stored row cannot be rendered", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = { ...row, type: "provider_incident" };
  mocks.findMany.mockResolvedValue([broken, { ...row, publicId: "ntf_bbcdefghijklmnopqrstuvwx" }]);
  const feed = await getNotificationFeedForScope(scope, { limit: 2, locale: "en" });
  expect(feed.items.map(({ title, body }) => ({ title, body }))).toEqual([
    { title: "Provider incident", body: null },
    { title: "Manual check summary", body: "1 failed" },
  ]);
  expect(log).toHaveBeenCalledTimes(1);
  log.mockRestore();
});
