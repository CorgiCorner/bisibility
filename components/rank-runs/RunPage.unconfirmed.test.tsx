import { paymentQuote } from "@/components/action-payment/payment-test-fixture";
import { renderWithProjectRunsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RunPage } from "./RunPage";
import { runPageFixture } from "./RunPageFixtures";
import { singleUnconfirmedRunFixture, unconfirmedRunFixture } from "./RunPageUnconfirmedFixture";

vi.mock("@/components/shell/AppRealtimeProvider", () => ({
  useAppRealtime: () => ({ operations: [], status: "live" }),
}));

describe("completed run with unconfirmed checks", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([true, false])(
    "links a single unconfirmed target to its check log (can mutate: %s)",
    (canMutate) => {
      render(
        <RunPage
          {...singleUnconfirmedRunFixture}
          items={[
            {
              ...singleUnconfirmedRunFixture.items[0],
              startedAt: "2026-10-07T10:00:00.000Z",
              finishedAt: "2026-10-07T10:01:00.000Z",
            },
          ]}
          now="2026-11-23T12:00:00.000Z"
          canMutate={canMutate}
          projectRef="prj_example"
        />,
      );

      expect(screen.getByRole("status", { name: "Result not confirmed" })).toBeVisible();
      const note = within(screen.getByRole("note"));
      expect(screen.getByRole("note")).toHaveTextContent(
        "We couldn’t confirm the provider’s result for a check. The check wasn’t retried to avoid duplicate usage.",
      );
      expect(note.getByText(/No confirmed position was saved/)).toHaveTextContent(
        "A separate check would be needed to look for a new position.",
      );
      expect(screen.getByText("1 of 1 selected targets started")).toBeVisible();
      expect(screen.getByText("1 of 1 targets processed")).toBeVisible();
      expect(screen.getByText("1 unconfirmed target")).toBeVisible();
      expect(screen.queryByRole("button", { name: /review|retry|unconfirmed target/i })).toBeNull();
      expect(screen.queryByRole("radio", { name: "Needs review" })).toBeNull();

      const table = within(screen.getByRole("table"));
      const history = note.getByRole("link", { name: "View check log" });
      expect(history).toHaveAttribute(
        "href",
        "/app/prj_example/rank-tracker/kw_alpha?checkLogAt=2026-10-07T10%3A00%3A00.000Z#check-history",
      );
      expect(history).not.toHaveAttribute("target");
      expect(table.getByRole("link")).toHaveAttribute(
        "href",
        "/app/prj_example/rank-tracker/kw_alpha",
      );
      const status = table.getByRole("cell", { name: /Not confirmed/ });
      expect(within(status).getByText("No retry to avoid duplicate usage.")).toBeVisible();
      expect(table.queryByRole("columnheader", { name: "Note" })).toBeNull();
    },
  );

  it("keeps the run status when its target is no longer available", () => {
    render(
      <RunPage {...singleUnconfirmedRunFixture} items={[]} canMutate projectRef="prj_example" />,
    );

    expect(screen.getByRole("status", { name: "Failed" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "View check log" })).toBeNull();
    expect(screen.queryByText("1 unconfirmed target")).toBeNull();
  });

  it.each([null, "2026-08-01T10:00:00.000Z", "invalid"])(
    "omits the Check log link for unavailable attempt time %s",
    (startedAt) => {
      render(
        <RunPage
          {...singleUnconfirmedRunFixture}
          items={[
            {
              ...singleUnconfirmedRunFixture.items[0],
              startedAt,
              finishedAt: "2026-10-07T10:01:00.000Z",
            },
          ]}
          now="2026-11-23T12:00:00.000Z"
          canMutate
          projectRef="prj_example"
        />,
      );
      expect(screen.queryByRole("link", { name: "View check log" })).toBeNull();
      expect(screen.queryByRole("link", { name: "View keyword history" })).toBeNull();
      expect(within(screen.getByRole("table")).getByRole("link")).toHaveAttribute(
        "href",
        "/app/prj_example/rank-tracker/kw_alpha",
      );
    },
  );

  it.each([false, true])(
    "keeps Failed until all targets are known, then uses the full evidence (all unconfirmed: %s)",
    async (allUnconfirmed) => {
      const user = userEvent.setup();
      const nextItem = allUnconfirmed ? unconfirmedRunFixture.items[1] : runPageFixture.items[2];
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ data: [nextItem], meta: { next_cursor: null } }),
        }),
      );
      render(
        <RunPage
          {...unconfirmedRunFixture}
          items={singleUnconfirmedRunFixture.items}
          nextCursor="more-targets"
          run={{ ...unconfirmedRunFixture.run, startedTargets: allUnconfirmed ? 2 : 1 }}
          canMutate
          projectRef="prj_example"
        />,
      );

      expect(screen.getByRole("status", { name: "Failed" })).toBeVisible();
      expect(screen.getByRole("note")).toHaveTextContent("The check wasn’t retried");
      expect(screen.queryByRole("link", { name: "View check log" })).toBeNull();
      await user.click(screen.getByRole("button", { name: "Show 2 targets that need review" }));
      await user.click(screen.getByRole("button", { name: "Load more" }));
      const table = within(screen.getByRole("table"));
      await table.findByRole("link", { name: nextItem.keyword.text });
      expect(screen.queryByRole("link", { name: "View check log" })).toBeNull();

      if (allUnconfirmed) {
        expect(screen.getByRole("status", { name: "Result not confirmed" })).toBeVisible();
        expect(screen.getByRole("note")).toHaveTextContent("Those checks weren’t retried");
        expect(screen.getByText("2 unconfirmed targets")).toBeVisible();
        expect(screen.queryByRole("button", { name: /review/i })).toBeNull();
      } else {
        expect(screen.getByRole("status", { name: "Failed" })).toBeVisible();
        expect(table.getByRole("columnheader", { name: "Note" })).toBeVisible();
        expect(table.getByText("Paused target - resumes when you unpause it")).toBeVisible();
        expect(table.getAllByText("No retry to avoid duplicate usage.")).toHaveLength(1);
      }
    },
  );

  it("keeps the confirmed failure status and retry action in a mixed run", async () => {
    const user = userEvent.setup();
    const [uncertain, other] = unconfirmedRunFixture.items;
    const run = unconfirmedRunFixture.run;
    render(
      <RunPage
        {...unconfirmedRunFixture}
        items={[uncertain, { ...other, blockedReason: null, status: "failed" }]}
        run={{ ...run, counts: { ...run.counts, failed: 1, skipped: 1 } }}
        canMutate
        projectRef="prj_example"
      />,
    );

    expect(screen.getByRole("status", { name: "Failed" })).toBeVisible();
    expect(screen.getByRole("note")).toHaveTextContent("The check wasn’t retried");
    expect(screen.getByRole("button", { name: "Retry 1 failed target" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "View check log" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show 1 target that needs review" }));
    expect(screen.getByRole("radio", { name: "Needs review" })).toBeChecked();
    expect(screen.getByRole("region", { name: "Targets in this run" }).parentElement).toHaveFocus();
    expect(within(screen.getByRole("table")).getByRole("link")).toHaveTextContent(
      uncertain.keyword.text,
    );
    expect(screen.getByRole("status", { name: "Failed" })).toBeVisible();
  });

  it("finishes progress and preserves started facts and unknown charges", () => {
    const quote = paymentQuote();
    render(
      <RunPage
        {...unconfirmedRunFixture}
        run={{
          ...unconfirmedRunFixture.run,
          payment: {
            actionId: unconfirmedRunFixture.run.id,
            quoteId: quote.id,
            option: quote.option,
            state: "unknown",
            charge: { ...quote.charge, certainty: "unknown", value: null },
          },
        }}
        canMutate
        projectRef="prj_example"
      />,
    );
    expect(screen.getByText("2 of 2 selected targets started")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByText("2 of 2 targets processed")).toBeInTheDocument();
    expect(screen.queryByText("Remaining")).toBeNull();
    expect(screen.queryByText("Skipped before start")).toBeNull();
    expect(screen.queryByText(/\$/)).toBeNull();
    expect(
      screen.getByText("On your Example provider key · Charge not confirmed"),
    ).toBeInTheDocument();
    expect(screen.queryByText("estimate 4")).toBeNull();
    expect(screen.getByText("2 unconfirmed targets")).toBeVisible();
    expect(screen.queryByRole("button", { name: /review|retry|unconfirmed targets/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "View check log" })).toBeNull();
    const table = within(screen.getByRole("table"));
    expect(table.getAllByRole("link")).toHaveLength(2);
    expect(table.getAllByText("Not confirmed")).toHaveLength(2);
    expect(table.queryByText("Cost not recorded")).toBeNull();
    expect(table.queryByText("Payment details unavailable")).toBeNull();
    expect(table.queryByText("Not recorded")).toBeNull();
    expect(table.getAllByText("No retry to avoid duplicate usage.")).toHaveLength(2);
  });
});
