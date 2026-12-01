import { mergeMessageCatalogs } from "@/i18n/catalog-contract";
import type { SeoCostWidget } from "@/lib/conversions/surface";
import dashboard from "@/messages/core/en/project-dashboard.json";
import costs from "@/messages/core/en/project-usage-costs.json";
import shared from "@/messages/core/en/shared.json";
import type { Meta, StoryObj } from "@storybook/react";
import { ProjectDashboardMessages } from "./ProjectDashboardMessages";
import { SeoCostCard } from "./SeoCostCard";

const messages = mergeMessageCatalogs(shared, dashboard, costs);
const projectRef = "prj_story";
const meta = {
  component: SeoCostCard,
  decorators: [
    (Story) => (
      <ProjectDashboardMessages messages={messages}>
        <Story />
      </ProjectDashboardMessages>
    ),
  ],
  title: "Dashboard/SEO cost",
} satisfies Meta<typeof SeoCostCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const emptyMonth = {
  canEdit: true,
  hasCostHistory: false,
  kind: "ready",
  month: "2026-11",
  tiles: { custom: [], provider: [], seo: [], subscriptions: [] },
} satisfies SeoCostWidget;

export const Ready: Story = {
  args: {
    model: {
      canEdit: true,
      hasCostHistory: true,
      kind: "ready",
      month: "2026-11",
      tiles: {
        custom: [],
        provider: [{ currency: "USD", minor: 0 }],
        seo: [{ currency: "USD", minor: 6200 }],
        subscriptions: [{ currency: "USD", minor: 6200 }],
      },
    },
    projectRef,
  },
};

export const Empty: Story = {
  args: {
    model: emptyMonth,
    projectRef,
  },
};

export const HistoricalOnly: Story = {
  args: {
    model: { ...emptyMonth, hasCostHistory: true },
    projectRef,
  },
};
