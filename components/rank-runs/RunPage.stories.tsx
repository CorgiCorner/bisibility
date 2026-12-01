import { DateDisplayProvider } from "@/components/dates/DateFormatProvider";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import messages from "@/messages/core/en/project-runs-rank-runs.json";
import sharedMessages from "@/messages/core/en/shared.json";
import type { Meta, StoryObj } from "@storybook/react";
import { userEvent, within } from "storybook/test";
import { RunPage } from "./RunPage";
import { runPageFixture } from "./RunPageFixtures";
import { singleUnconfirmedRunFixture, unconfirmedRunFixture } from "./RunPageUnconfirmedFixture";

const meta = {
  args: { ...runPageFixture, canMutate: true, projectRef: "prj_example" },
  component: RunPage,
  decorators: [
    (Story, context) => (
      <FeatureMessagesProvider
        locale="en"
        messages={{ ...sharedMessages, ...messages }}
        timeZone="UTC"
      >
        <DateDisplayProvider>
          <main
            className="min-h-dvh bg-bg p-4 text-fg lg:p-8"
            data-theme={context.parameters.theme}
          >
            <div className="mx-auto max-w-[1400px]">
              <Story />
            </div>
          </main>
        </DateDisplayProvider>
      </FeatureMessagesProvider>
    ),
  ],
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
  title: "Rank tracker/Run",
} satisfies Meta<typeof RunPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "default" };

export const RunstatePartial: Story = {
  args: {
    run: {
      ...runPageFixture.run,
      costCents: 409,
      counts: { ...runPageFixture.run.counts, completed: 672, deferred: 4, failed: 12 },
      finishedAt: "2026-08-31T14:31:08.000Z",
      outcome: "partial",
      status: "completed",
    },
  },
  name: "runstate-partial",
};

export const RunstateSucceeded: Story = {
  args: {
    run: {
      ...runPageFixture.run,
      costCents: 416,
      counts: { ...runPageFixture.run.counts, completed: 694, deferred: 0, failed: 0, skipped: 0 },
      finishedAt: "2026-08-31T14:30:26.000Z",
      outcome: "succeeded",
      status: "completed",
    },
  },
  name: "runstate-succeeded",
};

export const ThemeDark: Story = { name: "theme-dark", parameters: { theme: "dark" } };

export const DialogCancelRun: Story = {
  name: "dialog-cancel-run",
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Cancel run" }));
  },
};

export const ItemsSkippedFilter: Story = {
  name: "items-skipped-filter",
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "6 targets need review" }),
    );
  },
};

export const RunstatePlanned: Story = {
  args: {
    run: {
      ...runPageFixture.run,
      costCents: 0,
      counts: { ...runPageFixture.run.counts, completed: 0, failed: 0, total: 694 },
      launchedAt: null,
      plannedFor: "2026-09-01T06:00:00.000Z",
      requestedBy: null,
      status: "planned",
      trigger: "scheduled",
    },
  },
  name: "runstate-planned",
};

export const Unconfirmed: Story = { args: unconfirmedRunFixture };

export const SingleUnconfirmed: Story = { args: singleUnconfirmedRunFixture };

export const AccountBlockedWithFailure: Story = {
  args: {
    run: {
      ...runPageFixture.run,
      status: "completed",
      outcome: "partial",
      counts: { ...runPageFixture.run.counts, completed: 1, deferred: 1, failed: 1, total: 3 },
      sharedDeferralCode: "provider_account_blocked",
    },
    items: [
      {
        ...runPageFixture.items[0],
        id: "account-deferred",
        accountBlocks: [
          { connectionId: "conn_data", provider: "DataForSEO", reason: "provider_billing" },
        ],
        status: "deferred",
        rankCheck: {
          errorCode: null,
          position: null,
          publicId: "check_deferred",
          rankingUrl: null,
        },
        deferralCode: "provider_account_blocked",
      },
      {
        ...runPageFixture.items[0],
        id: "provider-failure",
        accountBlocks: [
          { connectionId: "conn_data", provider: "DataForSEO", reason: "provider_billing" },
        ],
        status: "failed",
        rankCheck: {
          errorCode: "provider_transient",
          position: null,
          publicId: "check_story",
          rankingUrl: null,
        },
      },
    ],
    nextCursor: null,
  },
};
