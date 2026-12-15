import { renderWithShellMessages } from "@/i18n/test-support/render-with-feature-messages";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectDashboardPulse } from "./ProjectDashboardPulse";

const sampleProject: ProjectOverviewItem = {
  publicId: "prj_a00000000000000000000001",
  name: "Linear",
  domain: "linear.app",
  createdAt: "2026-12-01T10:00:00.000Z",
  role: "owner",
  domainVerified: true,
  frozen: false,
  isDefault: false,
  isSample: false,
  hasAnyData: true,
  siteAudit: { healthScore: 98, pages: 184, partial: false, errors: 4, warnings: 12 },
  domainRating: 64,
  drSeries: [54, 58, 61, 64],
  backlinks: {
    referringDomains: 1400,
    referringDomainsDelta: 86,
    backlinksTotal: 5400,
    domainRank: 64,
    series: [1200, 1400],
  },
  domainOverview: {
    organicTraffic: 38200,
    organicTrafficDelta: 4100,
    organicKeywords: 6900,
    organicKeywordsDelta: 520,
    trafficSeries: [32000, 38200],
    keywordsSeries: [6100, 6900],
  },
  tracked: {
    total: 42,
    checked: 42,
    top3: 12,
    top4_10: 16,
    top11_20: 9,
    pos21Plus: 5,
    improved: 14,
    declined: 3,
    avgPosition: 10,
    lastCheckedAt: "2026-12-08T10:00:00.000Z",
  },
  gsc: {
    connected: true,
    clicks: 13900,
    clicksDelta: 3500,
    impressions: 334800,
    impressionsDelta: 24000,
    ctr: 4.2,
    ctrDelta: 0.3,
    avgPosition: 8.4,
    positionDelta: 0.7,
    clicksSeries: [10000, 13900],
    impressionsSeries: [300000, 334800],
    ctrSeries: [3.9, 4.2],
    positionSeries: [9.1, 8.4],
  },
};

describe("ProjectDashboardPulse", () => {
  it("renders cross-module overview strip and switches to Search Console metrics", () => {
    renderWithShellMessages(<ProjectDashboardPulse isCloud project={sampleProject} />);

    expect(screen.getByText("Linear")).toBeVisible();
    expect(screen.getByText("Verified")).toBeVisible();
    expect(screen.getByText("98")).toBeVisible();
    expect(screen.getByText("1.4K")).toBeVisible();
    expect(screen.getByText("38.2K")).toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "Search Console" }));
    expect(screen.getByText("13.9K")).toBeVisible();
    expect(screen.getByText("334.8K")).toBeVisible();
    expect(screen.getByText("4.2%")).toBeVisible();
  });
});
