import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "storybook/test";
import { OverviewToolbar } from "./OverviewToolbar";
import { ProjectDashboardMessages } from "./ProjectDashboardMessages";

const meta = {
  args: {
    initialSelected: {
      availableTags: ["Docs", "Product"],
      deviceValue: "all",
      marketOptions: [
        { label: "Spain", secondary: "Spanish", value: "loc_es_es" },
        { label: "Spain", secondary: "English", value: "loc_es_en" },
        { label: "Belgium", secondary: "Dutch", value: "loc_be_nl" },
      ],
      marketValues: [],
      rangeValue: "28d",
      tagValue: null,
    },
    projectRef: "prj_story",
  },
  component: OverviewToolbar,
  decorators: [
    (Story) => (
      <ProjectDashboardMessages>
        <div className="min-h-[180px] bg-bg px-7 pt-5.5">
          <Story />
        </div>
      </ProjectDashboardMessages>
    ),
  ],
  parameters: { nextjs: { appDirectory: true } },
  title: "Overview/Toolbar",
} satisfies Meta<typeof OverviewToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const EmptyTags: Story = {
  args: {
    initialSelected: { ...meta.args.initialSelected, availableTags: [] },
    placement: "inline",
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Tag" }));
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", { name: "Create tag" }),
    ).toHaveAttribute("href", "/app/prj_story/settings/tags?add=1");
  },
};
