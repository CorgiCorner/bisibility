import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { ThemeRoot } from "@/components/ui/ThemeRoot";
import scheduleMessages from "@/messages/core/en/project-runs-schedules.json";
import type { Meta, StoryObj } from "@storybook/react";
import { ScheduleEditorMembers } from "./ScheduleEditorMembers";

const meta = {
  title: "dashboard-schedule-editor-members",
  component: ScheduleEditorMembers,
  parameters: {
    chromatic: { viewports: [375, 768, 1024] },
    layout: "fullscreen",
    themeControls: false,
  },
  decorators: [
    (Story) => (
      <FeatureMessagesProvider locale="en" messages={scheduleMessages} timeZone="UTC">
        <Story />
      </FeatureMessagesProvider>
    ),
    (Story, context) => (
      <ThemeRoot
        className="min-h-screen bg-bg p-4 text-fg sm:p-5"
        data-theme={context.parameters.theme ?? "light"}
      >
        <div className="mx-auto max-w-[1180px]">
          <Story />
        </div>
      </ThemeRoot>
    ),
  ],
  args: {
    memberCount: 2,
    onOpenDrawer: () => undefined,
    pendingMembers: [
      {
        name: "static site generator",
        pending: true,
        publicId: "kw_pending",
        sourceName: "Daily 06:00",
        targetCount: 2,
      },
    ],
    scheduleName: "Commercial daily",
    storedMembers: [{ name: "api first cms", publicId: "kw_stored", targetCount: 3 }],
  },
} satisfies Meta<typeof ScheduleEditorMembers>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "default" };

export const Empty: Story = {
  name: "empty",
  args: { memberCount: 0, pendingMembers: [], storedMembers: [] },
};

export const ThemeDark: Story = {
  name: "theme-dark",
  parameters: { theme: "dark" },
};

export const Compact: Story = {
  args: { compact: true },
};

export const CompactDark: Story = {
  args: { compact: true },
  parameters: { theme: "dark" },
};
