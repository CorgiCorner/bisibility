import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoadingRegion, SkeletonBar, SkeletonTableFrame } from "./LoadingSkeleton";

describe("LoadingSkeleton", () => {
  it("renders sibling status outside aria-busy and separates aria-busy from aria-hidden", () => {
    const { container, getByRole } = render(
      <LoadingRegion label="Loading projects" statusText="Loading project list">
        <SkeletonBar className="h-6 w-40" />
      </LoadingRegion>,
    );

    const status = getByRole("status");
    expect(status.textContent).toBe("Loading project list");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(status.closest("[aria-hidden='true']")).toBeNull();

    const region = getByRole("region", { name: "Loading projects" });
    expect(region.getAttribute("aria-busy")).toBe("true");
    expect(region.getAttribute("aria-hidden")).toBeNull();

    const hiddenWrapper = container.querySelector("[aria-hidden='true']");
    expect(hiddenWrapper).not.toBeNull();
    expect(hiddenWrapper?.getAttribute("aria-busy")).toBeNull();

    const bar = hiddenWrapper?.querySelector("span");
    expect(bar?.className).toContain("motion-safe:animate-pulse");
    expect(bar?.className).toContain("rounded-control");
    expect(bar?.className).toContain("bg-bg-sunken");
  });

  it("matches DataTable header height, density row height, alternating widths, and subtitles", () => {
    const { container } = render(
      <SkeletonTableFrame columns={3} rows={2} density="compact" showRowSubtitle />,
    );

    const header = container.querySelector(".bg-table-header-bg") as HTMLElement | null;
    expect(header).not.toBeNull();
    expect(header?.style.height).toBe("42px");
    const headerBars = header?.querySelectorAll("span") ?? [];
    expect(headerBars).toHaveLength(3);
    for (const bar of headerBars) {
      expect(bar.className).toContain("bg-border");
      expect(bar.className).toContain("motion-safe:animate-pulse");
    }

    const rowBars = [...container.querySelectorAll(".border-border-soft")] as HTMLElement[];
    expect(rowBars).toHaveLength(2);
    expect(rowBars[0]?.style.height).toBe("56px");
    expect(rowBars[0]?.className).toContain("py-2");
    expect(rowBars[0]?.querySelector(".gap-1")).not.toBeNull();
    expect(rowBars[0]?.querySelectorAll("span.h-3\\.5").length).toBeGreaterThanOrEqual(1);
    expect(rowBars[0]?.querySelectorAll("span.h-3")).toHaveLength(1);
    expect(rowBars[0]?.innerHTML).toContain("w-[72%]");
    expect(rowBars[1]?.innerHTML).toContain("w-[58%]");
    expect(container.querySelectorAll("button, a, input, select")).toHaveLength(0);
  });

  it("supports bordered={false}, pagination, and falls back to label for LoadingRegion status", () => {
    const { container, getByRole } = render(
      <LoadingRegion label="Loading audit log">
        <SkeletonTableFrame columns={2} rows={1} bordered={false} pagination />
      </LoadingRegion>,
    );

    expect(getByRole("status").textContent).toBe("Loading audit log");
    const frame = container.querySelector("[data-density='standard']");
    expect(frame?.className).not.toContain("border-border");
    expect(
      frame?.querySelector("[data-skeleton-rows] + [data-skeleton-pagination]"),
    ).not.toBeNull();
    const paginationFooter = frame?.querySelector("[data-skeleton-pagination]");
    expect(paginationFooter).toHaveClass("justify-end");
    expect(paginationFooter?.querySelector(".h-8\\.5")).not.toBeNull();
    expect(paginationFooter?.querySelectorAll(".size-7\\.5")).toHaveLength(2);
    const header = frame?.querySelector(".bg-table-header-bg");
    expect(header?.className).toContain("border-b");
    expect(header?.className).not.toContain("border-y");
    expect(frame?.querySelector("[data-skeleton-rows] > :last-child")?.className).toContain(
      "last:border-b-0",
    );
  });

  it("supports headerTopBorder and settled DataTable box geometry for columnSpecs", () => {
    const { container } = render(
      <SkeletonTableFrame
        rows={1}
        bordered={false}
        headerTopBorder
        columnSpecs={[
          { size: 200, minSize: 160, flex: 1 },
          { size: 85, minSize: 80, align: "end" },
          { size: 96, minSize: 96, align: "end" },
        ]}
      />,
    );

    const header = container.querySelector(".bg-table-header-bg");
    expect(header?.className).toContain("border-y");
    expect(header?.className).not.toContain("gap-4");
    expect(header?.className).not.toContain("px-4");
    const scroll = container.querySelector("[data-skeleton-scroll]") as HTMLElement | null;
    expect(scroll).not.toBeNull();
    expect(scroll?.className).toContain("overflow-x-auto");
    expect((scroll?.firstElementChild as HTMLElement | null)?.style.minWidth).toBe("380px");
    expect(header?.children).toHaveLength(3);
    const flexCell = header?.children[0] as HTMLElement;
    expect(flexCell.className).toContain("px-3");
    expect(flexCell.style.flexBasis).toBe("200px");
    expect(flexCell.style.flexGrow).toBe("1");
    expect(flexCell.style.flexShrink).toBe("0");
    expect(flexCell.style.minWidth).toBe("200px");
    const fixedCell = header?.children[1] as HTMLElement;
    expect(fixedCell.className).toContain("justify-end");
    expect(fixedCell.style.flexBasis).toBe("84px");
    expect(fixedCell.style.minWidth).toBe("84px");
    expect(fixedCell.style.maxWidth).toBe("84px");
    const firstRow = container.querySelector("[data-skeleton-rows] > div");
    expect(firstRow?.className).not.toContain("gap-4");
    expect(firstRow?.className).not.toContain("px-4");
    expect(container.querySelectorAll("button, a, input, select, [tabindex]")).toHaveLength(0);
  });

  it("supports edgePadding and measured containerWidth 4px distribution", () => {
    const specs = [
      { size: 184, minSize: 160, flex: 4 },
      { size: 85, minSize: 80 },
      { size: 110, minSize: 100 },
      { size: 160, minSize: 150 },
      { size: 350, minSize: 250, flex: 1 },
    ];
    const at1024 = render(
      <SkeletonTableFrame columnSpecs={specs} containerWidth={1024} edgePadding rows={1} />,
    );
    const header1024 = at1024.container.querySelectorAll(".bg-table-header-bg > div");
    expect(header1024[0]?.className).toContain("pl-4 pr-3");
    expect(header1024[1]?.className).toContain("px-3");
    expect(header1024[4]?.className).toContain("pl-3 pr-4");
    expect((header1024[0] as HTMLElement).style.flexBasis).toBe("292px");
    expect((header1024[4] as HTMLElement).style.flexBasis).toBe("376px");
    expect(
      (
        at1024.container.querySelector("[data-skeleton-scroll]")
          ?.firstElementChild as HTMLElement | null
      )?.style.minWidth,
    ).toBe("1024px");
    at1024.unmount();

    const at1200 = render(
      <SkeletonTableFrame columnSpecs={specs} containerWidth={1200} edgePadding rows={1} />,
    );
    const header1200 = at1200.container.querySelectorAll(".bg-table-header-bg > div");
    expect((header1200[0] as HTMLElement).style.flexBasis).toBe("432px");
    expect(
      (
        at1200.container.querySelector("[data-skeleton-scroll]")
          ?.firstElementChild as HTMLElement | null
      )?.style.minWidth,
    ).toBe("1200px");
    at1200.unmount();

    const keyedSpecs = [
      { id: "url", size: 184, minSize: 160, flex: 4 },
      { id: "status", size: 85, minSize: 80 },
      { id: "indexable", size: 110, minSize: 100 },
      { id: "links", size: 160, minSize: 150 },
      { id: "issues", size: 350, minSize: 250, flex: 1 },
    ];
    const resized1024 = render(
      <SkeletonTableFrame
        columnSizing={{ status: 160 }}
        columnSpecs={keyedSpecs}
        containerWidth={1024}
        edgePadding
        rows={1}
      />,
    );
    expect(
      (resized1024.container.querySelectorAll(".bg-table-header-bg > div")[0] as HTMLElement).style
        .flexBasis,
    ).toBe("232px");
    resized1024.unmount();

    const resized1200 = render(
      <SkeletonTableFrame
        columnSizing={{ status: 160 }}
        columnSpecs={keyedSpecs}
        containerWidth={1200}
        edgePadding
        rows={1}
      />,
    );
    expect(
      (resized1200.container.querySelectorAll(".bg-table-header-bg > div")[0] as HTMLElement).style
        .flexBasis,
    ).toBe("372px");
  });

  it("renders h-4 w-4 selection checkbox, places subtitles on primaryColIndex, supports hideHeader, and sticks pinned columns", () => {
    const specs = [
      { id: "selection", size: 44, minSize: 44, maxSize: 44, pin: "left" as const },
      { id: "name", size: 220, flex: 1 },
      {
        id: "actions",
        size: 60,
        minSize: 60,
        maxSize: 60,
        align: "end" as const,
        hideHeader: true,
        pin: "right" as const,
      },
    ];
    const { container } = render(
      <SkeletonTableFrame columnSpecs={specs} density="compact" rows={1} showRowSubtitle />,
    );
    const headerCells = [
      ...container.querySelectorAll(".bg-table-header-bg > div"),
    ] as HTMLElement[];
    expect(headerCells).toHaveLength(3);
    expect(headerCells[0]?.firstElementChild).toHaveClass("h-4", "w-4");
    expect(headerCells[0]).toHaveAttribute("data-pinned", "left");
    expect(headerCells[0]).toHaveClass("self-stretch", "bg-bg-elev");
    expect(headerCells[0]).not.toHaveClass("bg-table-header-bg");
    expect(headerCells[0]?.style.position).toBe("sticky");
    expect(headerCells[0]?.style.left).toBe("0px");
    expect(headerCells[0]?.style.zIndex).toBe("2");
    expect(headerCells[1]).not.toHaveAttribute("data-pinned");
    expect(headerCells[2]?.children).toHaveLength(0);
    expect(headerCells[2]).toHaveAttribute("data-pinned", "right");
    expect(headerCells[2]).toHaveClass("self-stretch", "bg-bg-elev");
    expect(headerCells[2]).not.toHaveClass("bg-table-header-bg");
    expect(headerCells[2]?.style.position).toBe("sticky");
    expect(headerCells[2]?.style.right).toBe("0px");
    expect(headerCells[2]?.style.zIndex).toBe("2");

    const firstRow = container.querySelector("[data-skeleton-rows]")?.firstElementChild;
    const bodyLeft = firstRow?.children[0] as HTMLElement;
    const bodyRight = firstRow?.children[2] as HTMLElement;
    expect(bodyLeft?.firstElementChild?.firstElementChild).toHaveClass("h-4", "w-4");
    expect(bodyLeft?.firstElementChild?.children).toHaveLength(1);
    expect(bodyLeft).toHaveAttribute("data-pinned", "left");
    expect(bodyLeft).toHaveClass("self-stretch", "bg-bg-elev");
    expect(bodyLeft?.style.position).toBe("sticky");
    expect(bodyLeft?.style.left).toBe("0px");
    expect(firstRow?.children[1]?.firstElementChild?.children).toHaveLength(2);
    expect(bodyRight).toHaveAttribute("data-pinned", "right");
    expect(bodyRight).toHaveClass("self-stretch", "bg-bg-elev");
    expect(bodyRight?.style.position).toBe("sticky");
    expect(bodyRight?.style.right).toBe("0px");
    expect(bodyRight?.style.zIndex).toBe("2");
  });

  it("computes cumulative multi-column left/right sticky offsets and stretches opaque pinned cells under narrow overflow", () => {
    const specs = [
      { id: "selection", size: 44, minSize: 44, maxSize: 44, pin: "left" as const },
      { id: "title", size: 120, minSize: 120, maxSize: 120, pin: "left" as const },
      { id: "middle", size: 300, minSize: 300, flex: 1 },
      { id: "status", size: 80, minSize: 80, maxSize: 80, pin: "right" as const },
      {
        id: "actions",
        size: 60,
        minSize: 60,
        maxSize: 60,
        align: "end" as const,
        hideHeader: true,
        pin: "right" as const,
      },
    ];
    const { container } = render(
      <SkeletonTableFrame columnSpecs={specs} containerWidth={375} rows={1} />,
    );
    const scrollInner = container.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(scrollInner?.style.minWidth).toBe("604px");
    const headerCells = [
      ...container.querySelectorAll(".bg-table-header-bg > div"),
    ] as HTMLElement[];
    const bodyCells = [
      ...(container.querySelector("[data-skeleton-rows]")?.firstElementChild?.children ?? []),
    ] as HTMLElement[];
    for (const cells of [headerCells, bodyCells]) {
      expect(cells[0]).toHaveClass("self-stretch", "bg-bg-elev");
      expect(cells[0]?.style.left).toBe("0px");
      expect(cells[1]).toHaveClass("self-stretch", "bg-bg-elev");
      expect(cells[1]?.style.left).toBe("44px");
      expect(cells[2]).not.toHaveAttribute("data-pinned");
      expect(cells[3]).toHaveClass("self-stretch", "bg-bg-elev");
      expect(cells[3]?.style.right).toBe("60px");
      expect(cells[4]).toHaveClass("self-stretch", "bg-bg-elev");
      expect(cells[4]?.style.right).toBe("0px");
    }
    expect(headerCells[4]?.children).toHaveLength(0);
  });
});
