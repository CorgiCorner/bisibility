import type { Meta, StoryObj } from "@storybook/react";
import { AiSearchDashboardCard } from "./AiSearchDashboardCard";
import { ProjectDashboardMessages } from "./ProjectDashboardMessages";

const meta = {
  component: AiSearchDashboardCard,
  decorators: [
    (Story) => (
      <ProjectDashboardMessages>
        <Story />
      </ProjectDashboardMessages>
    ),
  ],
  parameters: { nextjs: { appDirectory: true } },
  args: { projectRef: "prj_story" },
  title: "Dashboard/AI Search",
} satisfies Meta<typeof AiSearchDashboardCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {
  args: {
    model: {
      status: "ready",
      summary: {
        clicks: 120,
        ctr: 0.06,
        impressions: 2000,
        shareOfWebClicks: 0.24,
        topPages: [],
        window: { start: "2026-11-09", end: "2026-11-15" },
      },
      previous: { clicks: 80, ctr: 0.05, impressions: 1600 },
      rising: {
        page: "https://example.com/learn/search/understanding-search-performance",
        change: 1.5,
      },
    },
  },
};

export const NoProperty: Story = { args: { model: { status: "noProperty" } } };
export const Importing: Story = { args: { model: { status: "importing" } } };
export const Empty: Story = { args: { model: { status: "empty" } } };
