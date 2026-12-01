import { OverviewCoverageSummary } from "@/components/overview/OverviewCoverageSummary";
import { OverviewKpiGrid } from "@/components/overview/OverviewKpiGrid";
import { OverviewNoData } from "@/components/overview/OverviewNoData";
import { overviewFixture } from "@/components/overview/overview-fixtures";
import { ProjectDashboardMessages } from "@/components/overview/ProjectDashboardMessages";
import { unmeasuredOverviewReport } from "@/components/overview/quality-test-fixture";
import type { OverviewView } from "@/components/overview/types";
import { mergeMessageCatalogs } from "@/i18n/catalog-contract";
import type { FirstCheckRunPlan } from "@/lib/actions/rank-check-preview";
import dashboardEs from "@/messages/core/es-ES/project-dashboard.json";
import sharedEs from "@/messages/core/es-ES/shared.json";
import type { Meta, StoryObj } from "@storybook/react";

const noDataOverview = {
  ...overviewFixture,
  dataSource: {
    ...overviewFixture.dataSource,
    lastCheckAt: null,
    lastCheckProvider: null,
    nextCheckAt: null,
    primaryProvider: null,
    status: "notConnected",
  },
  distribution: overviewFixture.distribution.map((bucket) => ({ ...bucket, count: 0 })),
  firstPendingKeywordId: "kw_newsite_01",
  gettingStarted: { ...overviewFixture.gettingStarted, hasCheck: false, providerConnected: false },
  hasEverChecked: false,
  highlights: [
    {
      kind: "recentlyAdded",
      rows: ["ai visibility tracker", "brand monitoring tool", "content decay alerts"].map(
        (keyword, index) => ({
          id: `kw_newsite_${String(index + 1).padStart(2, "0")}`,
          keyword,
          note: {
            age: { kind: "justNow" as const },
            checkState: "firstCheckPending" as const,
            kind: "recentlyAdded" as const,
            url: null,
          },
          position: null,
          positionState: "awaitingFirstCheck" as const,
          positionTone: "muted" as const,
        }),
      ),
    },
  ],
  lastCheckAt: null,
  lastCheckEverAt: null,
  providerConnected: false,
  serpProviderState: "missing",
  state: "no-data",
  trackedKeywordCount: 20,
} satisfies OverviewView;

const readyOverview = {
  ...noDataOverview,
  firstCheckSourceReady: true,
  dataSource: { ...noDataOverview.dataSource, primaryProvider: "dataforseo", status: "healthy" },
  gettingStarted: { ...noDataOverview.gettingStarted, providerConnected: true },
  providerConnected: true,
  serpProviderState: "ready",
} satisfies OverviewView;

const needsAttentionOverview = {
  ...noDataOverview,
  dataSource: { ...noDataOverview.dataSource, status: "needsAttention" },
  serpProviderState: "needs_attention",
} satisfies OverviewView;

const runCheckNowAction = async () => ({ status: "running" });
const getFirstCheckRunPlanAction = async (): Promise<FirstCheckRunPlan> => ({
  budget: { capCents: 5000, spentCents: 1250 },
  budgetExhausted: false,
  estimatedCostPerCheckCents: 0.1,
  isSampleProject: false,
  providerReady: true,
  providers: ["dataforseo", "serpapi"],
  readyCount: 20,
  scope: {
    depth: 100,
    device: "desktop",
    engine: "google",
    frequency: "daily",
    location: "United States",
  },
});

const actionArgs = {
  getFirstCheckRunPlanAction,
  projectId: "prj_7Kd2Qf9m",
  projectRef: "prj_7Kd2Qf9m",
  runCheckNowAction,
};

const meta = {
  component: OverviewNoData,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <ProjectDashboardMessages>
        <div className="min-h-screen bg-bg p-6 text-fg">
          <div className="mx-auto max-w-7xl">
            <Story />
          </div>
        </div>
      </ProjectDashboardMessages>
    ),
  ],
  title: "Overview/OverviewNoData",
} satisfies Meta<typeof OverviewNoData>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MissingProvider: Story = {
  args: { budgetExhausted: false, ...actionArgs, overview: noDataOverview, runningCheckCount: 0 },
};

export const ProviderNeedsAttention: Story = {
  args: {
    budgetExhausted: false,
    ...actionArgs,
    overview: needsAttentionOverview,
    runningCheckCount: 0,
  },
};

export const ReadyForFirstCheck: Story = {
  args: { budgetExhausted: false, ...actionArgs, overview: readyOverview, runningCheckCount: 0 },
};

export const NoRecentlyAddedKeywords: Story = {
  args: {
    budgetExhausted: false,
    ...actionArgs,
    overview: { ...readyOverview, highlights: [{ kind: "recentlyAdded", rows: [] }] },
    runningCheckCount: 0,
  },
};

export const FirstCheckRunning: Story = {
  args: { budgetExhausted: false, ...actionArgs, overview: readyOverview, runningCheckCount: 1 },
};

export const UsageNeedsReview: Story = {
  args: {
    ...actionArgs,
    budgetExhausted: true,
    budgetReason: "usage_reconciliation_required",
    overview: readyOverview,
    runningCheckCount: 0,
  },
};

export const RankingFirstCheckFailed: Story = {
  args: ReadyForFirstCheck.args,
  render: () => {
    const projectRef = "prj_abcdefghijklmnopqrstuvwx";
    const report = unmeasuredOverviewReport(3);
    const kpis = overviewFixture.kpis.map((kpi) =>
      kpi.id === "trackedKeywords"
        ? { ...kpi, value: 3 }
        : ({
            ...kpi,
            delta: { kind: "firstCheckFailed", runPublicId: "rcr_abcdefghijklmnopqrstuvwx" },
            deltaTone: "negative",
            value: null,
          } satisfies OverviewView["kpis"][number]),
    );
    return (
      <ProjectDashboardMessages
        locale="es-ES"
        messages={mergeMessageCatalogs(sharedEs, dashboardEs)}
      >
        <div className="flex min-w-0 flex-col gap-4">
          <OverviewCoverageSummary
            emptyProject={false}
            kpis={kpis}
            projectRef={projectRef}
            report={report}
          />
          <OverviewKpiGrid
            kpis={kpis}
            projectRef={projectRef}
            qualityReport={report}
            visibilityCoverage={{ limited: false, measured: 0, total: 3 }}
          />
        </div>
      </ProjectDashboardMessages>
    );
  },
};
