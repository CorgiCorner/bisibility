import { beforeEach, expect, it, vi } from "vitest";
import { getPageIndexingReport } from "./report";
import { getSearchIndexSitemap, inspectSearchIndexUrls, listSearchIndexSitemaps } from "./service";

const mocks = vi.hoisted(() => ({
  fetchSitemaps: vi.fn(),
  findConnection: vi.fn(),
  inspect: vi.fn(),
  reserve: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { providerConnection: { findFirst: mocks.findConnection } },
}));
vi.mock("@/lib/presence/inspection-budget", () => ({ reserveInspections: mocks.reserve }));
vi.mock("@/lib/traffic/runtime-credentials", () => ({
  trafficRuntimeCredentials: () => ({
    apiKey: "fixture",
    login: "sc-creator-profile:example.com/channel/CreatorId",
  }),
}));
vi.mock("@/lib/providers/analytics/gsc", () => ({
  gscAnalyticsProvider: {
    createUrlInspectionSession: mocks.inspect,
    getSitemapStatus: mocks.fetchSitemaps,
    listSitemaps: mocks.fetchSitemaps,
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findConnection.mockResolvedValue({ credentialsEncrypted: "fixture", id: "connection" });
});

it.each([
  ["Page Indexing", () => getPageIndexingReport("project")],
  ["URL Inspection", () => inspectSearchIndexUrls("project", { urls: ["https://example.com/"] })],
  ["Sitemaps list", () => listSearchIndexSitemaps("project")],
  ["Sitemap detail", () => getSearchIndexSitemap("project", "https://example.com/sitemap.xml")],
] as const)("blocks %s at the authorized server query boundary", async (_label, load) => {
  await expect(load()).rejects.toMatchObject({
    code: "platform_property",
    name: "GscPlatformPropertyError",
  });
  expect(mocks.fetchSitemaps).not.toHaveBeenCalled();
  expect(mocks.inspect).not.toHaveBeenCalled();
  expect(mocks.reserve).not.toHaveBeenCalled();
});
