import { KpiCard } from "@/components/overview/KpiCard";
import { overviewFixture } from "@/components/overview/overview-fixtures";
import { ProjectDashboardMessages } from "@/components/overview/ProjectDashboardMessages";
import type { Meta, StoryObj } from "@storybook/react";

const meta = {
  title: "Overview/KpiCard",
  component: KpiCard,
  decorators: [
    (Story) => (
      <ProjectDashboardMessages>
        <div className="min-h-[180px] bg-bg p-6 text-fg">
          <Story />
        </div>
      </ProjectDashboardMessages>
    ),
  ],
} satisfies Meta<typeof KpiCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AvgPosition: Story = {
  args: overviewFixture.kpis[0],
};

export const FailedFirstCheck: Story = {
  args: {
    delta: { kind: "firstCheckFailed", runPublicId: "rcr_abcdefghijklmnopqrstuvwx" },
    deltaTone: "negative",
    id: "visibility",
    projectRef: "prj_story",
    value: null,
  },
};

export const Row: Story = {
  args: overviewFixture.kpis[0],
  render: () => (
    <div className="grid max-w-5xl grid-cols-2 gap-4 lg:grid-cols-4">
      {overviewFixture.kpis.map((kpi) => (
        <KpiCard {...kpi} key={kpi.id} />
      ))}
    </div>
  ),
};
