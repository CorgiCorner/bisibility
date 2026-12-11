import { withEvidenceShellMessages } from "@/.storybook/evidence-shell-messages";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { summarizeGscRows } from "@/lib/queries/projects-overview-helpers";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ProjectOverviewCard } from "./ProjectOverviewCard";

const cutoff = new Date("2026-10-01T00:00:00Z");
const days = Array.from({ length: 28 }, (_, day) => new Date(Date.UTC(2026, 9, day + 1)));

function makeProject(slug: string, name: string): ProjectOverviewItem {
  return {
    publicId: `prj_${slug}`,
    name,
    domain: `${slug}.example.com`,
    createdAt: cutoff.toISOString(),
    role: "owner",
    domainVerified: false,
    frozen: false,
    isDefault: false,
    isSample: false,
    hasAnyData: true,
    siteAudit: null,
    domainRating: null,
    drSeries: [],
    backlinks: null,
    domainOverview: null,
    tracked: {
      total: 0,
      checked: 0,
      top3: 0,
      top4_10: 0,
      top11_20: 0,
      pos21Plus: 0,
      improved: 0,
      declined: 0,
      avgPosition: null,
      lastCheckedAt: null,
    },
    gsc: summarizeGscRows([], false, cutoff),
  };
}

function searchConsoleProject(
  slug: string,
  name: string,
  metrics: (day: number) => { clicks: number; impressions: number; position: number },
): ProjectOverviewItem {
  const rows = days.map((date, day) => ({ date, ...metrics(day) }));
  return {
    ...makeProject(slug, name),
    domainVerified: true,
    gsc: summarizeGscRows(rows, true, cutoff),
  };
}

const impressionSpike = [7, 9, 8, 11, 12, 125, 86, 47, 28, 19, 16, 13, 10, 9];
const searchConsoleProjects = [
  searchConsoleProject("field-notes", "Field Notes", (day) => ({
    clicks: 0,
    impressions: [2, 5, 3, 7, 1, 4, 6][day % 7],
    position: day < 23 ? 8 : 74 + (day % 3),
  })),
  searchConsoleProject("studio", "Studio", (day) => ({
    clicks: day + [2, 7, 1, 5, 0, 3, 6][day % 7],
    impressions: day * 12 + [42, 75, 38, 65, 87, 30, 59][day % 7],
    position: 15 - Math.floor(day / 4) + (day % 3) / 2,
  })),
  searchConsoleProject("journal", "Journal", (day) => ({
    clicks: day === 5 ? 7 : day === 6 ? 4 : day % 3,
    impressions: impressionSpike[day] ?? 6 + (day % 4),
    position: day === 5 ? 5 : 18 + (day % 4),
  })),
];

const meta = {
  title: "Projects/ProjectOverviewCard",
  component: ProjectOverviewCard,
  decorators: [
    withEvidenceShellMessages,
    (Story) => (
      <div className="mx-auto max-w-6xl p-4">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
} satisfies Meta<typeof ProjectOverviewCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OverviewDomainRatingDrop: Story = {
  args: {
    isCloud: true,
    project: {
      ...makeProject("atlas", "Atlas"),
      domainRating: 18,
      drSeries: [...Array<number>(28).fill(19), 18],
    },
    tab: "overview",
  },
};

export const SearchConsoleCards: Story = {
  args: { isCloud: true, project: searchConsoleProjects[0], tab: "search_console" },
  render: ({ project, ...args }) => (
    <div className="grid gap-3.5">
      {[project, ...searchConsoleProjects.slice(1)].map((item) => (
        <ProjectOverviewCard {...args} key={item.publicId} project={item} />
      ))}
    </div>
  ),
};
