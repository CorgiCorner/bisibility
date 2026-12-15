import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { distributeDataTableWidths } from "@/components/ui/data-table/data-table-sizing";
import { DATA_TABLE_SELECTION_COLUMN_ID } from "@/components/ui/data-table/use-data-table";
import { projectPagesTabs } from "@/lib/pages/tabs";
import sharedEn from "@/messages/core/en/shared.json";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { byTagActionsMinSize } from "./PagesByTagPanel";
import { ProjectPagesLoading } from "./ProjectPagesLoading";
import { projectPagesColumns } from "./project-pages-columns";
import {
  PROJECT_PAGES_ALL_EDITABLE_COLUMN_SPECS,
  PROJECT_PAGES_BY_TAG_COLUMN_SPECS,
  PROJECT_PAGES_EXISTING_COLUMN_SPECS,
  PROJECT_PAGES_SELECTION_COLUMN_SPEC,
  projectPagesBlocks,
  projectPagesLayoutClassName,
} from "./project-pages-layout";

const tabs = ["all", "by-tag", "existing-vs-new", "compare"] as const;

describe("project pages loading", () => {
  it.each(tabs)("mirrors the %s block list", (tab) => {
    const { container } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <ProjectPagesLoading tab={tab} />
      </FeatureMessagesProvider>,
    );
    const root = container.querySelector("[data-pages-tab]");
    expect(root).toHaveAttribute("data-pages-blocks", projectPagesBlocks[tab].join(" "));
    expect(root).toHaveClass(...projectPagesLayoutClassName.split(" "));
    expect(
      [...container.querySelectorAll("[data-pages-section]")].map((node) =>
        node.getAttribute("data-pages-section"),
      ),
    ).toEqual([...projectPagesBlocks[tab]]);
  });

  it("ignores inherited Object prototype keys such as constructor", () => {
    const { container } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <ProjectPagesLoading tab="constructor" />
      </FeatureMessagesProvider>,
    );
    expect(container.querySelector("[data-pages-tab]")).toHaveAttribute("data-pages-tab", "all");
  });

  it("matches settled All (16 cols / 1960px editable) and By Tag (6 cols / 948px) geometry, alignment, and TabStrip", () => {
    const settledAll = projectPagesColumns({
      format: { number: String } as never,
      projectId: "prj_1",
      sources: [],
      t: ((key: string) => key) as never,
    }).map((col) => ({
      flex: col.meta?.flex,
      id: col.id ?? "",
      maxSize: col.maxSize,
      minSize: col.minSize,
      size: col.size,
    }));
    const settledEditableAll = [PROJECT_PAGES_SELECTION_COLUMN_SPEC, ...settledAll];
    expect(PROJECT_PAGES_SELECTION_COLUMN_SPEC.id).toBe(DATA_TABLE_SELECTION_COLUMN_ID);
    const settledAllWidths = distributeDataTableWidths(settledEditableAll, 0, {});
    const settledAllTotal = Object.values(settledAllWidths).reduce((sum, width) => sum + width, 0);
    expect(PROJECT_PAGES_ALL_EDITABLE_COLUMN_SPECS).toHaveLength(settledEditableAll.length);
    expect(settledAllTotal).toBe(1960);

    const allView = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <ProjectPagesLoading tab="all" />
      </FeatureMessagesProvider>,
    );
    expect(allView.container.querySelector("[data-tab-strip]")).not.toBeNull();
    expect(
      [...allView.container.querySelectorAll("[data-pages-loading-tab]")].map((el) =>
        el.getAttribute("data-pages-loading-tab"),
      ),
    ).toEqual(projectPagesTabs.map((item) => item.id));
    const toolbar = allView.container.querySelector('[data-pages-section="toolbar"]');
    expect(toolbar).toHaveClass("flex-wrap", "gap-2");
    expect(toolbar).not.toHaveClass("gap-2.5");
    expect(toolbar?.children).toHaveLength(9);
    expect(toolbar?.children[0]).toHaveClass("w-full", "sm:max-w-xs", "h-8.5");
    for (const child of [...(toolbar?.children ?? [])].slice(0, 7)) {
      expect(child).toHaveClass("h-8.5");
      expect(child).not.toHaveClass("ml-auto");
    }
    expect(toolbar?.querySelector("[data-pages-sitemap-read-at]")).toHaveClass(
      "text-ui-caption",
      "h-[1lh]",
    );
    const segmentPills = [
      ...(allView.container.querySelector("[data-pages-segments-skeleton] > div")?.children ?? []),
    ];
    expect(segmentPills).toHaveLength(3);
    for (const pill of segmentPills) {
      expect(pill).toHaveClass("h-8.5");
    }
    const sourcesRow = allView.container.querySelector('[data-pages-section="sources"]');
    expect(sourcesRow).toHaveClass("flex-wrap", "gap-x-3", "gap-y-2", "text-ui-caption");
    expect(sourcesRow?.querySelectorAll("[data-pages-source-item]")).toHaveLength(7);
    const sourcesAction = sourcesRow?.lastElementChild;
    expect(sourcesAction).toHaveClass("h-8.5");
    expect(sourcesAction).not.toHaveClass("ml-auto");
    expect(
      allView.container.querySelector('[data-pages-section="aiFilters"]')?.children,
    ).toHaveLength(3);
    const allScroll = allView.container.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(allScroll?.style.minWidth).toBe(`${settledAllTotal}px`);
    const allHeader = allView.container.querySelector(".bg-table-header-bg");
    expect(allHeader?.children).toHaveLength(settledEditableAll.length);
    const headerSelCell = allHeader?.children[0] as HTMLElement | undefined;
    expect(headerSelCell?.firstElementChild).toHaveClass("h-4", "w-4");
    expect(headerSelCell).toHaveAttribute("data-pinned", "left");
    expect(headerSelCell).toHaveClass("self-stretch", "bg-bg-elev");
    expect(headerSelCell).not.toHaveClass("bg-table-header-bg");
    expect(headerSelCell?.style.position).toBe("sticky");
    expect(headerSelCell?.style.left).toBe("0px");
    expect(allHeader?.children[6]?.className).toContain("justify-end");
    const firstAllRow = allView.container.querySelector("[data-skeleton-rows]")?.firstElementChild;
    const bodySelCell = firstAllRow?.children[0] as HTMLElement | undefined;
    expect(bodySelCell?.firstElementChild?.firstElementChild).toHaveClass("h-4", "w-4");
    expect(bodySelCell?.firstElementChild?.children).toHaveLength(1);
    expect(bodySelCell).toHaveAttribute("data-pinned", "left");
    expect(bodySelCell).toHaveClass("self-stretch", "bg-bg-elev");
    expect(bodySelCell?.style.position).toBe("sticky");
    expect(bodySelCell?.style.left).toBe("0px");
    expect(firstAllRow?.children[1]?.firstElementChild?.children).toHaveLength(1);
    expect(allView.container.querySelector("[data-skeleton-pagination]")).not.toBeNull();
    allView.unmount();

    const byTagTotal = Object.values(
      distributeDataTableWidths(PROJECT_PAGES_BY_TAG_COLUMN_SPECS, 0, {}),
    ).reduce((sum, width) => sum + width, 0);
    expect(byTagTotal).toBe(948);
    expect(PROJECT_PAGES_BY_TAG_COLUMN_SPECS.at(-1)?.size).toBe(byTagActionsMinSize);

    const tagView = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <ProjectPagesLoading tab="by-tag" />
      </FeatureMessagesProvider>,
    );
    expect(tagView.container.querySelector('[data-pages-section="lead"]')?.children).toHaveLength(
      2,
    );
    expect(tagView.container.querySelector('[data-pages-section="aiFilters"]')).toBeNull();
    const tagScroll = tagView.container.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(tagScroll?.style.minWidth).toBe(`${byTagTotal}px`);
    const tagHeader = tagView.container.querySelector(".bg-table-header-bg");
    expect(tagHeader?.children).toHaveLength(PROJECT_PAGES_BY_TAG_COLUMN_SPECS.length);
    expect(tagHeader?.children[3]?.className).toContain("justify-end");
    expect(tagView.container.querySelector("[data-skeleton-pagination]")).toBeNull();
    tagView.unmount();

    const existingTotal = Object.values(
      distributeDataTableWidths(PROJECT_PAGES_EXISTING_COLUMN_SPECS, 0, {}),
    ).reduce((sum, width) => sum + width, 0);
    expect(existingTotal).toBe(800);
    const existingView = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <ProjectPagesLoading tab="existing-vs-new" />
      </FeatureMessagesProvider>,
    );
    const controls = existingView.container.querySelector('[data-pages-section="controls"]');
    expect(controls?.children).toHaveLength(4);
    for (const child of [...(controls?.children ?? [])]) {
      expect(child).toHaveClass("h-8.5");
    }
    expect(controls?.lastElementChild).toHaveClass("ml-auto");
    expect(
      existingView.container.querySelector("[data-pages-existing-baseline]")?.children,
    ).toHaveLength(2);
    expect(existingView.container.querySelector("[data-pages-existing-chart]")).toHaveClass(
      "h-[280px]",
    );
    expect(
      existingView.container.querySelector("[data-pages-existing-legend]")?.children,
    ).toHaveLength(2);
    const summaryGrid = existingView.container.querySelector("[data-pages-existing-summary]");
    expect(summaryGrid).toHaveClass("sm:grid-cols-3");
    expect(summaryGrid?.children).toHaveLength(3);
    for (const tile of [...(summaryGrid?.children ?? [])]) {
      expect(tile).toHaveClass("p-3", "gap-1");
    }
    const existingScroll = existingView.container.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(existingScroll?.style.minWidth).toBe(`${existingTotal}px`);
    const existingHeader = existingView.container.querySelector(".bg-table-header-bg");
    expect(existingHeader?.children).toHaveLength(PROJECT_PAGES_EXISTING_COLUMN_SPECS.length);
    for (const cell of [...(existingHeader?.children ?? [])].slice(1)) {
      expect(cell.className).toContain("justify-end");
    }
    expect(existingView.container.querySelector("[data-skeleton-pagination]")).toBeNull();
    existingView.unmount();
  });
});
