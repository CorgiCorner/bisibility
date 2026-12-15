import { readFileSync } from "node:fs";
import MarketTrackerLoading from "@/app/(regional)/app/(workspace)/[project]/m/[market]/rank-tracker/loading";
import PromptTrackerRedirectLoading from "@/app/(regional)/app/(workspace)/[project]/prompt-tracker/loading";
import TrackerLoading from "@/app/(regional)/app/(workspace)/[project]/rank-tracker/loading";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { MarketsPageLoading } from "@/components/markets/page/MarketsPageLoading";
import { RunDetailLoading } from "@/components/rank-runs/RunDetailLoading";
import { ResearchPageLoading } from "@/components/research/ResearchLoadingSkeletons";
import researchEn from "@/messages/core/en/project-research.json";
import sharedEn from "@/messages/core/en/shared.json";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AiTrackingLoading } from "./AiTrackingLoading";
import { AiVisibilityLoading } from "./AiVisibilityLoading";
import { AiVisibilityRouteLoading } from "./AiVisibilityRouteLoading";
import { DashboardLoadingContent } from "./DashboardLoading";
import { PromptResearchLoading } from "./PromptResearchLoading";

afterEach(cleanup);

describe("tracking loading boundaries", () => {
  it("does not infer a General, Local or competitor report before personal context resolves", () => {
    const { container } = render(<DashboardLoadingContent />);
    expect(container.querySelector("[data-loading-widget]")).toBeNull();
    expect(container.querySelector("[data-loading-dashboard-toolbar]")).not.toBeNull();
    expect(container.querySelector("[data-loading-dashboard-coverage]")).not.toBeNull();
    expect(container.querySelector("button, input, a")).toBeNull();
  });
  it("keeps explicit competitor scope separate from organic metrics", () => {
    const { container } = render(<DashboardLoadingContent preset="competitors" />);
    expect(container.querySelector('[data-loading-widget="competitor_comparison"]')).not.toBeNull();
    expect(container.querySelector('[data-loading-widget="organic_kpis"]')).toBeNull();
    expect(container.querySelector('[data-loading-widget="local_business_results"]')).toBeNull();
  });
  it("includes the explicit Local projection without replacing the organic General widgets", () => {
    const { container } = render(<DashboardLoadingContent preset="local" />);
    expect(container.querySelector('[data-loading-widget="organic_kpis"]')).not.toBeNull();
    expect(
      container.querySelector('[data-loading-widget="local_business_results"]'),
    ).not.toBeNull();
  });
  it("has an AI Tracking route boundary with no heading duplicate or interactive fake controls", () => {
    const { container } = render(<AiTrackingLoading />);
    expect(container.querySelector('[data-tracking-loading="ai-tracking"]')).not.toBeNull();
    expect(container.querySelector("[data-loading-metrics]")).not.toBeNull();
    expect(container.querySelector("[data-loading-table]")).not.toBeNull();
    expect(container.querySelector("h1, button, input, a")).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
  it("keeps prompt-tracker redirect loading empty without flashing stale skeletons", () => {
    const { container } = render(<PromptTrackerRedirectLoading />);
    expect(container.firstChild).toBeNull();
  });
  it("mirrors Prompt Research with a description and two draft cards", () => {
    const { container } = render(<PromptResearchLoading />);
    const page = container.querySelector('[data-tracking-loading="prompt-research"]');
    expect(page).not.toBeNull();
    expect(page?.querySelectorAll("[data-slot='card']")).toHaveLength(2);
    expect(container.querySelector("button, input, a")).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
  it("uses an Brand Visibility form fallback instead of keyword research results", () => {
    const { container } = render(<AiVisibilityLoading />);
    expect(container.querySelector("[data-loading-fields]")).not.toBeNull();
    expect(container.querySelector("[data-loading-table]")).toBeNull();
    expect(container.querySelector("button, input, a")).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("inert");
  });
  it("keeps DashboardLoadingContent inert", () => {
    const { container } = render(<DashboardLoadingContent />);
    expect(container.querySelector('[data-tracking-loading="dashboard"]')).toHaveAttribute("inert");
  });
  it("uses the same report-scope boundary for project and market trackers", () => {
    expect(MarketTrackerLoading).toBe(TrackerLoading);
    const { container } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <TrackerLoading />
      </FeatureMessagesProvider>,
    );
    expect(container.querySelector("[data-loading-report-scope]")).not.toBeNull();
    expect(container.querySelector("[data-loading-report-summary]")).toBeNull();
    expect(
      container.querySelector(
        '[data-testid="keywords-loading-viewport"] [data-testid="data-table-footer"]',
      ),
    ).not.toBeNull();
    expect(container.querySelector("[data-loading-tracker-tabs]")?.children).toHaveLength(2);
  });
  it("renders AI Visibility Sources with filters, separate group toggle row, and plan before table in DOM order", () => {
    const { container } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <AiVisibilityRouteLoading tab="sources" />
      </FeatureMessagesProvider>,
    );
    const sections = [...container.querySelectorAll("[data-visibility-section]")].map((node) =>
      node.getAttribute("data-visibility-section"),
    );
    expect(sections).toEqual(["tabs", "lead", "filters", "tiles", "groupToggle", "plan", "table"]);
  });
  it("keeps legacy overview redirect and loading pointed at the canonical dashboard", () => {
    const route = "app/(regional)/app/(workspace)/[project]/overview/";
    expect(readFileSync(`${route}page.tsx`, "utf8")).toContain(
      "redirect(dashboardRoute(project, search))",
    );
    expect(readFileSync(`${route}loading.tsx`, "utf8")).toContain("DashboardLoading as default");
  });
  it("keeps scrollable containers inert inside aria-hidden across AI Visibility, Markets, Run Detail, and Research", () => {
    const messages = { ...sharedEn, ...researchEn };
    for (const ui of [
      <AiVisibilityRouteLoading key="av" tab="overview" />,
      <MarketsPageLoading key="mk" />,
      <RunDetailLoading key="rd" />,
      <ResearchPageLoading key="rs" />,
    ]) {
      const { container, unmount } = render(
        <FeatureMessagesProvider locale="en" messages={messages} timeZone="UTC">
          {ui}
        </FeatureMessagesProvider>,
      );
      expect(container.querySelectorAll('[role="status"]').length).toBeGreaterThanOrEqual(1);
      const scrollers =
        '[aria-hidden="true"] [class*="overflow-x-auto"],[aria-hidden="true"] [class*="overflow-auto"],[aria-hidden="true"] [class*="overflow-y-auto"]';
      for (const el of container.querySelectorAll(scrollers)) {
        expect(el.closest("[inert]")).not.toBeNull();
      }
      expect(
        container.querySelectorAll("button, a, input, select, textarea, [tabindex]"),
      ).toHaveLength(0);
      unmount();
    }
  });
});
