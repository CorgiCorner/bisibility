import {
  SOV_LIST_CLASS,
  SOV_NAME_COL_CLASS,
  SOV_ROW_CLASS,
} from "@/components/competitors/competitors-sov-layout";
import { competitorSetColumns } from "@/components/competitors/set/competitor-set-columns";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { distributeDataTableWidths } from "@/components/ui/data-table/data-table-sizing";
import { headToHeadGridTemplate } from "@/lib/competitors/head-to-head-view";
import sharedEn from "@/messages/core/en/shared.json";
import { setNavigationState } from "@/tests/next-navigation";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CompetitorsLoading from "./loading";

function renderLoading() {
  return render(
    <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
      <CompetitorsLoading />
    </FeatureMessagesProvider>,
  );
}

describe("CompetitorsLoading", () => {
  it("renders neutral fallback without active tab or SOV chart when tab query is absent", () => {
    setNavigationState();
    const { container, unmount } = renderLoading();
    expect(container.querySelector("[data-competitors-loading-tab]")).toHaveAttribute(
      "data-competitors-loading-tab",
      "neutral",
    );
    expect(container.querySelectorAll("[data-active='true']")).toHaveLength(0);
    expect(container.querySelector(".rounded-full.bg-border")).toBeNull();
    expect(container.querySelector("[data-skeleton-scroll]")?.closest("[inert]")).not.toBeNull();
    unmount();
  });

  it.each(["overview", "gap", "discover", "tracked"] as const)(
    "renders %s-specific skeleton and highlights the active tab",
    (tab) => {
      setNavigationState({ searchParams: { tab } });
      const { container, unmount } = renderLoading();
      const root = container.querySelector("[data-competitors-loading-tab]");
      expect(root).toHaveAttribute("data-competitors-loading-tab", tab);
      expect(root).toHaveClass("gap-5");
      const domainSwitcher = container.querySelector("[data-competitors-domain-switcher]");
      expect(domainSwitcher).toHaveClass(
        "rounded-control",
        "border",
        "bg-bg-elev",
        "px-3",
        "py-1.5",
      );
      expect(domainSwitcher?.children).toHaveLength(2);
      expect(domainSwitcher?.children[0]?.children).toHaveLength(2);
      expect(domainSwitcher?.children[1]?.children).toHaveLength(3);
      expect(container.querySelectorAll("[data-active='true']")).toHaveLength(1);
      if (tab === "overview") {
        const toolbar = container.querySelector("[data-competitors-comparison-toolbar]");
        expect(toolbar?.querySelector("[data-competitors-scope-controls]")).not.toBeNull();
        expect(container.querySelectorAll(".rounded-control.border.bg-bg-sunken")).toHaveLength(1);
        const kpiTiles = [
          ...(container.querySelector("[data-competitors-kpi-strip]")?.children ?? []),
        ];
        expect(kpiTiles).toHaveLength(4);
        for (const tile of kpiTiles) {
          expect(tile).toHaveClass("p-3", "gap-1");
        }
        const sovList = container.querySelector("[data-competitors-sov-list]");
        expect(sovList).toHaveClass(...SOV_LIST_CLASS.split(" "));
        const sovRows = [...container.querySelectorAll("[data-competitors-sov-row]")];
        expect(sovRows).toHaveLength(5);
        for (const [idx, row] of sovRows.entries()) {
          expect(row).toHaveClass(...SOV_ROW_CLASS.split(" "));
          expect(row.children[1]).toHaveClass(...SOV_NAME_COL_CLASS.split(" "));
          expect(row.querySelector(".xl\\:flex")).not.toBeNull();
          if (idx > 0) {
            expect(row.children[1]?.children[0]?.children[1]).not.toHaveClass("mt-0.5");
            const actions = row.querySelector("[data-competitors-sov-actions]");
            expect(actions?.children).toHaveLength(3);
            expect(actions?.children[0]).toHaveClass("h-7", "w-7");
            expect(actions?.children[1]).toHaveClass("h-7", "w-7");
            expect(actions?.children[2]).toHaveClass("h-[30px]", "w-[30px]");
          }
        }
        const opps = container.querySelector("[data-competitors-opportunities]");
        expect(opps?.querySelector("[data-competitors-opportunities-header]")).toHaveClass(
          "flex-wrap",
        );
        const oppGrid = opps?.querySelector(".min-w-\\[620px\\]");
        expect(oppGrid).not.toBeNull();
        expect(opps?.querySelector("[data-competitors-opportunities-head]")?.children).toHaveLength(
          5,
        );
        const oppRows = [...(oppGrid?.children ?? [])].slice(1);
        expect(oppRows).toHaveLength(5);
        expect(oppRows[0]).not.toHaveClass("border-t");
        expect(oppRows[0]).not.toHaveClass("border-b");
        expect(oppRows[0]?.querySelectorAll(".h-5\\.5.rounded-full")).toHaveLength(2);
        for (const oppRow of oppRows.slice(1)) {
          expect(oppRow).toHaveClass("border-t");
          expect(oppRow).not.toHaveClass("border-b");
          expect(oppRow.querySelectorAll(".h-5\\.5.rounded-full")).toHaveLength(2);
        }
      } else if (tab === "gap") {
        expect(container.querySelector("[data-competitors-comparison-toolbar]")).not.toBeNull();
        expect(container.querySelector("[data-competitors-gap-card]")).not.toBeNull();
        expect(container.querySelector("[data-competitors-gap-toolbar]")).not.toBeNull();
        expect(container.querySelector("[data-skeleton-pagination]")).toBeNull();
        // The DOM may respace the template, so compare it with the same value read back from a probe.
        const probe = document.createElement("div");
        probe.style.gridTemplateColumns = headToHeadGridTemplate(4, { showActions: true });
        expect(probe.style.gridTemplateColumns).not.toBe("");
        const templates = [...container.querySelectorAll<HTMLElement>("[style]")].map(
          (element) => element.style.gridTemplateColumns,
        );
        expect(templates).toContain(probe.style.gridTemplateColumns);
      } else if (tab === "discover") {
        expect(container.querySelector("[data-competitors-discover-intro]")).not.toBeNull();
      } else if (tab === "tracked") {
        const settled = competitorSetColumns({
          canDelete: false,
          canEdit: false,
          dateDisplay: { locale: "en", timeZone: "UTC" } as never,
          markets: [],
          onEdit: () => undefined,
          onNavigate: () => undefined,
          onRemove: () => undefined,
          projectId: "prj_1",
          projectRef: "prj_1" as never,
          t: ((key: string) => key) as never,
        }).map((col) => ({
          flex: col.meta?.flex,
          id: col.id ?? "",
          maxSize: col.maxSize,
          minSize: col.minSize,
          size: col.size,
        }));
        const settledWidth = Object.values(distributeDataTableWidths(settled, 0, {})).reduce(
          (sum, w) => sum + w,
          0,
        );
        expect(settledWidth).toBe(948);
        const trackedCard = container.querySelector("[data-competitors-tracked-card]");
        expect(trackedCard).not.toBeNull();
        expect(trackedCard?.querySelector("[data-density='standard']")).not.toBeNull();
        const scrollChild = trackedCard?.querySelector("[data-skeleton-scroll]")
          ?.firstElementChild as HTMLElement;
        expect(scrollChild?.style.minWidth).toBe(`${settledWidth}px`);
        expect(trackedCard?.querySelector(".bg-table-header-bg")?.children).toHaveLength(
          settled.length,
        );
        const trackedHeaderActions = trackedCard?.querySelector(".bg-table-header-bg")
          ?.lastElementChild as HTMLElement | null;
        expect(trackedHeaderActions?.className).toContain("justify-end");
        expect(trackedHeaderActions?.children).toHaveLength(0);
        expect(trackedHeaderActions).toHaveAttribute("data-pinned", "right");
        expect(trackedHeaderActions).toHaveClass("self-stretch", "bg-bg-elev");
        expect(trackedHeaderActions).not.toHaveClass("bg-table-header-bg");
        expect(trackedHeaderActions?.style.position).toBe("sticky");
        expect(trackedHeaderActions?.style.right).toBe("0px");
        const trackedRowActions = trackedCard?.querySelector("[data-skeleton-rows]")
          ?.firstElementChild?.lastElementChild as HTMLElement | null;
        expect(trackedRowActions).toHaveAttribute("data-pinned", "right");
        expect(trackedRowActions).toHaveClass("self-stretch", "bg-bg-elev");
        expect(trackedRowActions?.style.position).toBe("sticky");
        expect(trackedRowActions?.style.right).toBe("0px");
      }
      unmount();
    },
  );
});
