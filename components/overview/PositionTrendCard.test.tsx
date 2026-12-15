import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import dashboardMessages from "@/messages/core/en/project-dashboard.json";
import sharedMessages from "@/messages/core/en/shared.json";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { PositionTrendCard } from "./PositionTrendCard";

const { lineChart } = vi.hoisted(() => ({ lineChart: vi.fn() }));

vi.mock("@/components/charts/TimeSeriesChart", () => ({
  TimeSeriesChart: (props: unknown) => {
    lineChart(props);
    return <div data-testid="line-chart" />;
  },
}));

const messages = { ...dashboardMessages, ...sharedMessages };

function withMessages(children: ReactNode) {
  return (
    <FeatureMessagesProvider locale="en" messages={messages} timeZone="UTC">
      {children}
    </FeatureMessagesProvider>
  );
}

function renderTrend(props: ComponentProps<typeof PositionTrendCard>) {
  return render(withMessages(<PositionTrendCard {...props} />));
}

describe("PositionTrendCard", () => {
  it("retains the chart-line-up icon for its empty state", () => {
    const { container } = renderTrend({ data: [], empty: true });

    expect(container.querySelector('[data-icon="ChartLineUpIcon"]')).toBeInTheDocument();
    expect(container.querySelector('[data-icon="ChartBarIcon"]')).not.toBeInTheDocument();
  });

  it("plots a single recorded day instead of asking for another check", () => {
    renderTrend({
      data: [
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-06-18",
          label: null,
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 1,
        },
      ],
    });

    expect(screen.queryByText("Trend appears after the next check")).not.toBeInTheDocument();
    expect(screen.getByTestId("line-chart")).toBeInTheDocument();
    expect(lineChart).toHaveBeenLastCalledWith(
      expect.objectContaining({
        renderTooltip: expect.any(Function),
        series: [expect.objectContaining({ values: [1], dots: true })],
      }),
    );
    expect(lineChart.mock.lastCall?.[0]).not.toHaveProperty("tooltip");
  });

  it("shows the definition and a separate takeaway below the title", () => {
    const takeaway: NonNullable<ComponentProps<typeof PositionTrendCard>["takeaway"]> = {
      days: 21,
      kind: "slipped",
      value: 0.8,
      window: "firstTrackedDays",
    };
    renderTrend({
      data: [
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-07-16",
          label: "2026-07-16",
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 3,
        },
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-07-17",
          label: null,
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 2,
        },
      ],
      takeaway,
    });

    expect(lineChart).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dateKeys: ["2026-07-16", ""],
        labels: ["2026-07-16", "now"],
        margin: { top: 12, right: 16, bottom: 0, left: 16 },
        renderTooltip: expect.any(Function),
        yWidth: 20,
      }),
    );
    expect(lineChart.mock.lastCall?.[0]).not.toHaveProperty("tooltip");
    expect(
      screen.getByRole("region", {
        name: "Position trend chart. Average position slipped 0.8 in the first 21 days of tracking.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Average position slipped 0.8 in the first 21 days of tracking.", {
        selector: "p",
      }),
    ).toBeVisible();
    const definition = screen.getByText(
      "Daily average position of ranked keywords. Lower is better - #1 is the top.",
      { selector: "p" },
    );
    const renderedTakeaway = screen.getByText(
      "Average position slipped 0.8 in the first 21 days of tracking.",
      { selector: "p" },
    );
    expect(definition).toBeVisible();
    expect(renderedTakeaway).toBeVisible();
    expect(definition).not.toBe(renderedTakeaway);
    expect(
      screen
        .getByRole("heading", { name: "Position trend" })
        .closest("[data-overview-chart-header]"),
    ).not.toHaveClass("min-h-[96px]");
    expect(
      screen.queryByRole("button", {
        name: "Daily average position of ranked keywords. Lower is better - #1 is the top.",
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /21 days/ })).not.toBeInTheDocument();
  });

  it("renders no takeaway line without a takeaway or enough history", () => {
    const { container, rerender } = renderTrend({
      data: [
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-07-16",
          label: "2026-07-16",
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 3,
        },
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-07-17",
          label: null,
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 2,
        },
      ],
    });

    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(
      screen
        .getByRole("heading", { name: "Position trend" })
        .closest("[data-overview-chart-header]"),
    ).not.toHaveClass("min-h-[96px]");

    rerender(
      withMessages(
        <PositionTrendCard
          data={[
            {
              comparisonKey: "synthetic-series",
              dateKey: "2026-07-17",
              label: null,
              rankedKeywordCount: 0,
              rankedKeywords: [],
              value: 2,
            },
          ]}
          takeaway={{ days: 21, kind: "slipped", value: 0.8, window: "firstTrackedDays" }}
        />,
      ),
    );

    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(screen.queryByText(/21 days/)).not.toBeInTheDocument();
  });

  it("renders the takeaway loading treatment below the title", () => {
    const { container } = renderTrend({
      data: [
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-07-16",
          label: "2026-07-16",
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 3,
        },
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-07-17",
          label: "now",
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 2,
        },
      ],
      takeawayLoading: true,
    });

    expect(
      container.querySelector("div[aria-hidden][class*='motion-safe:animate-pulse']"),
    ).toBeInTheDocument();
  });

  it("plots the day's markers and hides them from the legend toggle", async () => {
    const user = userEvent.setup();
    const marker = {
      dateKey: "2026-11-02",
      id: "note",
      kind: "note" as const,
      title: "Title change",
    };
    renderTrend({
      data: [
        {
          comparisonKey: "synthetic-series",
          dateKey: "2026-11-02",
          label: "2026-11-02",
          rankedKeywordCount: 0,
          rankedKeywords: [],
          value: 3,
        },
      ],
      markers: [marker],
      projectRef: "prj_1",
    });

    expect(lineChart).toHaveBeenLastCalledWith(
      expect.objectContaining({ markerProjectRef: "prj_1", markers: [marker] }),
    );
    expect(screen.getByRole("link", { name: "Open Annotations" })).toHaveAttribute(
      "href",
      "/app/prj_1/annotations",
    );
    const legend = screen.getByRole("switch", { name: "Markers" }).closest("[data-tab-strip]");
    expect(screen.getByTestId("line-chart").compareDocumentPosition(legend ?? document.body)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await user.click(screen.getByRole("switch", { name: "Markers" }));
    expect(screen.getByRole("switch", { name: "Markers" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: /Note/ })).not.toBeInTheDocument();
  });
});
