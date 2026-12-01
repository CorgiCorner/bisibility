import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import {
  auditIssueOverviewFromPages,
  inlineAuditIssuePages,
} from "@/lib/site-audit/issue-overview";
import type { SiteAuditRecheckProgress } from "@/lib/site-audit/recheck-contract";
import type { SavedSiteAudit } from "@/lib/site-audit/schema";
import messages from "@/messages/core/en/project-site-audit.json";
import sharedMessages from "@/messages/core/en/shared.json";
import polishMessages from "@/messages/core/pl/project-site-audit.json";
import polishSharedMessages from "@/messages/core/pl/shared.json";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { SiteAuditWorkspace } from "./SiteAuditWorkspace";
import { auditFixture } from "./story-fixtures";

const meta = {
  title: "App/SiteAudit/Workspace",
  component: SiteAuditWorkspace,
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <FeatureMessagesProvider
        locale="en"
        messages={{ ...sharedMessages, ...messages }}
        timeZone="UTC"
      >
        <div className="mx-auto max-w-[1200px] p-6">
          <Story />
        </div>
      </FeatureMessagesProvider>
    ),
  ],
  args: {
    domain: "acme.com",
    projectId: "prj_demo",
    canRun: true,
    initial: null,
    history: [],
    runAction: async () => auditFixture,
    readAction: async () => auditFixture,
  },
} satisfies Meta<typeof SiteAuditWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Empty: Story = {};
export const Results: Story = {
  args: {
    initial: auditFixture,
    history: [
      { id: auditFixture.id, createdAt: auditFixture.createdAt, title: "Site audit: acme.com" },
    ],
  },
};
const pastAudit: SavedSiteAudit = {
  ...auditFixture,
  id: "agr_demo_audit_previous",
  createdAt: "2026-09-25T09:30:00.000Z",
  result: {
    ...auditFixture.result,
    startedAt: "2026-09-25T09:30:00.000Z",
    completedAt: "2026-09-25T09:30:02.000Z",
  },
};
export const FindingRecheck: Story = {
  args: {
    ...Results.args,
    workerEnabled: true,
    history: [
      ...(Results.args?.history ?? []),
      { id: pastAudit.id, createdAt: pastAudit.createdAt, title: "Site audit: acme.com" },
    ],
    readAction: async (input?: { reportId: string }) =>
      input?.reportId === pastAudit.id ? pastAudit : auditFixture,
  },
  render: (args) => {
    let status: SiteAuditRecheckProgress | null = null;
    return (
      <SiteAuditWorkspace
        {...args}
        issueActions={{
          overview: async () => auditIssueOverviewFromPages(auditFixture.result.pages),
          pages: async ({ issue, after }) =>
            inlineAuditIssuePages(auditFixture.result.pages, issue, after),
          recheck: {
            read: async () => status,
            start: async () => {
              status = {
                state: "resolved",
                result: {
                  state: "fixed",
                  checkedAt: auditFixture.result.completedAt,
                  observedStatus: 200,
                  targets: [],
                },
              };
              return status;
            },
          },
        }}
      />
    );
  },
};
/** Recheck stays queued, then running, and resolves on the second poll (about 6 s). */
export const FindingRecheckPolling: Story = {
  args: FindingRecheck.args,
  render: (args) => {
    let status: SiteAuditRecheckProgress | null = null;
    let reads = 0;
    return (
      <SiteAuditWorkspace
        {...args}
        issueActions={{
          overview: async () => auditIssueOverviewFromPages(auditFixture.result.pages),
          pages: async ({ issue, after }) =>
            inlineAuditIssuePages(auditFixture.result.pages, issue, after),
          recheck: {
            read: async () => {
              reads += 1;
              if (status?.state === "queued" && reads >= 2) status = { state: "running" };
              else if (status?.state === "running")
                status = {
                  state: "resolved",
                  result: {
                    state: "present",
                    checkedAt: auditFixture.result.completedAt,
                    observedStatus: 200,
                    targets: [],
                  },
                };
              return status;
            },
            start: async () => {
              reads = 0;
              status = { state: "queued" };
              return status;
            },
          },
        }}
      />
    );
  },
};
const runningAudit = {
  ...auditFixture,
  result: {
    ...auditFixture.result,
    target: "https://example.com/",
    pages: auditFixture.result.pages.map((page) => ({
      ...page,
      url: page.url.replace("acme.com", "example.com"),
      finalUrl: page.finalUrl.replace("acme.com", "example.com"),
      canonical: page.canonical?.replace("acme.com", "example.com") ?? null,
      internalLinks: page.internalLinks.map((url) => url.replace("acme.com", "example.com")),
    })),
  },
  run: {
    state: "running",
    stopReason: null,
    pagesCrawled: 2,
    budgetPages: 15,
    requests: 3,
    startedAt: null,
    completedAt: null,
  },
};
export const InProgress: Story = {
  args: {
    domain: "example.com",
    workerEnabled: true,
    initial: runningAudit,
    readAction: async () => runningAudit,
    cancelAction: async () => undefined,
  },
  render: (args) => {
    let current: SavedSiteAudit = runningAudit;
    return (
      <SiteAuditWorkspace
        {...args}
        initial={current}
        readAction={async () => current}
        cancelAction={async () => {
          if (!current.run) return;
          current = {
            ...current,
            run: { ...current.run, state: "cancelled", stopReason: "cancelled" },
          };
        }}
        resumeAction={async () => {
          if (!current.run) return;
          current = { ...current, run: { ...current.run, state: "running", stopReason: null } };
        }}
      />
    );
  },
};
export const InProgressPolish: Story = {
  args: {
    domain: "example.com",
    workerEnabled: true,
    initial: runningAudit,
    readAction: async () => runningAudit,
    cancelAction: async () => undefined,
  },
  render: (args) => (
    <FeatureMessagesProvider
      locale="pl"
      messages={{ ...polishSharedMessages, ...polishMessages }}
      timeZone="UTC"
    >
      <SiteAuditWorkspace {...args} />
    </FeatureMessagesProvider>
  ),
};
export const DiscoveryLimited: Story = {
  args: {
    ...FindingRecheck.args,
    initial: {
      ...auditFixture,
      run: {
        ...runningAudit.run,
        state: "stopped",
        stopReason: "discovery_limit",
        discoveryLimited: true,
      },
    },
  },
};
export const ReadOnly: Story = { args: { canRun: false, initial: auditFixture } };
export const ExpiredDetails: Story = {
  args: {
    ...Results.args,
    initial: {
      ...auditFixture,
      result: { ...auditFixture.result, pages: [], detailsExpiredAt: "2026-11-01T10:00:00Z" },
    },
    issueActions: {
      overview: async () => auditIssueOverviewFromPages(auditFixture.result.pages),
      pages: async () => null,
    },
  },
};
export const ActiveAudits: Story = {
  args: {
    ...Results.args,
    workerEnabled: true,
    allowance: {
      maxPages: 5_000,
      perAudit: 5_000,
      poolRemaining: 34_100,
      poolResetsAt: "2026-12-01T00:00:00.000Z",
      trial: false,
      verification: "verified",
      verifiedMaxPages: 5_000,
      activeAudits: 3,
      concurrentAudits: 3,
      alternatives: [],
    },
    activeAuditsAction: async () => [
      {
        id: "agr_running",
        projectId: "prj_demo",
        projectName: "Acme marketing",
        reportId: "agr_running",
        state: "running",
        kind: "audit",
      },
      {
        id: "agr_queued",
        projectId: "prj_uk",
        projectName: "Acme United Kingdom corporate website",
        reportId: "agr_queued",
        state: "queued",
        kind: "audit",
      },
    ],
  },
};
export const Failure: Story = {
  args: {
    runAction: async () => {
      throw new Error("Site audit rate limit reached. Try again in one minute.");
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run audit" }));
    await expect(canvas.getByRole("alert")).toBeVisible();
  },
};
export const RunAudit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run audit" }));
    await expect(canvas.getByText("URL issues")).toBeVisible();
  },
};

export const PageDetails: Story = {
  args: { initial: auditFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getAllByRole("button", { name: "Page details" })[0]);
    await expect(
      within(canvasElement.ownerDocument.body).getByRole("dialog", { name: "Page details" }),
    ).toBeVisible();
  },
};

export const LoadingResults: Story = {
  args: { runAction: async () => new Promise(() => {}) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Run audit" }));
    await expect(within(canvasElement).getByRole("table")).toBeVisible();
  },
};
