"use client";

import { PageContent } from "@/components/shell/PageContent";
import { Card } from "@/components/ui/Card";
import { SkeletonBar, SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import { LoadingStatus } from "@/components/ui/LoadingStatus";
import { revealTab, TabStrip } from "@/components/ui/Tabs";
import { type ProjectPagesTabId, projectPagesTabs, resolveProjectPagesTab } from "@/lib/pages/tabs";
import { cn } from "@/lib/ui/cn";
import { useSearchParams } from "next/navigation";
import {
  PROJECT_PAGES_ALL_EDITABLE_COLUMN_SPECS,
  PROJECT_PAGES_BY_TAG_COLUMN_SPECS,
  PROJECT_PAGES_EXISTING_COLUMN_SPECS,
  projectPagesBlocks,
} from "./project-pages-layout";

function PagesBlockSkeleton({ block, tab }: Readonly<{ block: string; tab: ProjectPagesTabId }>) {
  if (block === "tabs") {
    return (
      <div className="min-w-0" data-pages-section={block}>
        <TabStrip bordered inert>
          <div className="flex w-max gap-1">
            {projectPagesTabs.map((item) => (
              <div
                key={item.id}
                ref={item.id === tab ? revealTab : undefined}
                className={cn(
                  "-mb-px inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2",
                  item.id === tab ? "border-accent" : "border-transparent",
                )}
                data-active={item.id === tab ? "true" : undefined}
                data-pages-loading-tab={item.id}
              >
                <SkeletonBar className="h-3.5 w-16" />
                {item.id === "all" || item.id === "by-tag" ? (
                  <SkeletonBar radius="control" className="h-4.5 w-6" />
                ) : null}
              </div>
            ))}
          </div>
        </TabStrip>
      </div>
    );
  }
  if (block === "lead") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2" data-pages-section={block}>
        <SkeletonBar className="h-4 w-72 max-w-full" />
        <SkeletonBar className="h-8.5 w-24 shrink-0" />
      </div>
    );
  }
  if (block === "controls") {
    return (
      <div className="flex flex-wrap items-center gap-2" data-pages-section={block}>
        <SkeletonBar className="h-8.5 w-44" />
        <SkeletonBar className="h-8.5 w-32" />
        <SkeletonBar className="h-8.5 w-32" />
        <SkeletonBar className="ml-auto h-8.5 w-32" />
      </div>
    );
  }
  if (block === "sources") {
    return (
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-ui-caption"
        data-pages-section={block}
      >
        <SkeletonBar className="h-[1lh] w-14 text-ui-caption" />
        {["w-16", "w-20", "w-14", "w-20", "w-16", "w-18", "w-16"].map((width, index) => (
          <span className="inline-flex items-center gap-1.5" data-pages-source-item="" key={index}>
            <SkeletonBar radius="full" className="size-1.5 shrink-0" />
            <SkeletonBar className={cn("h-[1lh] text-ui-caption", width)} />
          </span>
        ))}
        <SkeletonBar className="h-8.5 w-24" />
      </div>
    );
  }
  if (block === "aiFilters") {
    return (
      <div className="flex min-w-0 flex-wrap gap-2" data-pages-section={block}>
        <SkeletonBar className="h-8.5 w-20" />
        <SkeletonBar className="h-8.5 w-32" />
        <SkeletonBar className="h-8.5 w-28" />
      </div>
    );
  }
  if (block === "toolbar") {
    return (
      <div className="flex flex-wrap items-center gap-2" data-pages-section={block}>
        <SkeletonBar className="h-8.5 w-full sm:max-w-xs" />
        <SkeletonBar className="h-8.5 w-28" />
        <SkeletonBar className="h-8.5 w-24" />
        <SkeletonBar className="h-8.5 w-28" />
        <SkeletonBar className="h-8.5 w-24" />
        <SkeletonBar className="h-8.5 w-20" />
        <SkeletonBar className="h-8.5 w-24" />
        <SkeletonBar className="h-[1lh] w-36 text-ui-caption" data-pages-sitemap-read-at="" />
        <div className="w-full min-w-0 overflow-x-auto" data-pages-segments-skeleton="" inert>
          <div className="flex w-max items-center gap-1">
            {[0, 1, 2].map((seg) => (
              <SkeletonBar radius="full" className="h-8.5 w-24" key={seg} />
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (block === "filters") {
    if (tab === "compare") {
      return (
        <div data-pages-section={block}>
          <Card>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((field) => (
                <div key={field} className="flex flex-col gap-1.5">
                  <SkeletonBar className="h-3 w-20" />
                  <SkeletonBar className="h-9 w-full" />
                </div>
              ))}
            </div>
          </Card>
        </div>
      );
    }
    return (
      <div
        className="flex flex-wrap items-center gap-2 rounded-card border border-border bg-bg-elev p-4"
        data-pages-section={block}
      >
        <SkeletonBar className="h-8 w-44" />
        <SkeletonBar className="h-8 w-32" />
        <SkeletonBar className="h-8 w-32" />
      </div>
    );
  }
  if (block === "chart") {
    if (tab === "existing-vs-new") {
      return (
        <div
          className="grid gap-3 rounded-card border border-border bg-bg-elev p-4"
          data-pages-section={block}
        >
          <SkeletonBar className="h-[1lh] w-48 text-ui-section" />
          <div
            className="flex flex-wrap items-center justify-between gap-2"
            data-pages-existing-baseline=""
          >
            <SkeletonBar className="h-[1lh] w-64 max-w-full text-ui-caption" />
            <SkeletonBar className="h-[1lh] w-28 text-ui-caption" />
          </div>
          <SkeletonBar radius="card" className="h-[280px] w-full" data-pages-existing-chart="" />
          <div className="flex flex-wrap items-center gap-3" data-pages-existing-legend="">
            {[0, 1].map((item) => (
              <span className="inline-flex items-center gap-1" key={item}>
                <SkeletonBar radius="full" className="size-2" />
                <SkeletonBar className="h-[1lh] w-16 text-ui-caption" />
              </span>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3" data-pages-existing-summary="">
            {[0, 1, 2].map((tile) => (
              <div
                key={tile}
                className="flex min-w-0 flex-col gap-1 rounded-card border border-border bg-bg-elev p-3"
              >
                <SkeletonBar className="h-[1lh] w-20 text-ui-micro" />
                <SkeletonBar className="h-[1lh] w-14 text-ui-body" />
                <SkeletonBar className="h-[1lh] w-28 max-w-full text-ui-micro" />
              </div>
            ))}
          </div>
        </div>
      );
    }
    return (
      <div
        className="grid gap-3 rounded-card border border-border bg-bg-elev p-4"
        data-pages-section={block}
      >
        <SkeletonBar className="h-4 w-44" />
        {tab === "compare" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((tile) => (
              <div key={tile} className="grid gap-1.5 rounded-control border border-border p-3">
                <SkeletonBar className="h-3 w-20" />
                <SkeletonBar className="h-6 w-14" />
              </div>
            ))}
          </div>
        ) : null}
        <SkeletonBar
          radius="card"
          className={cn("w-full", tab === "compare" ? "h-[280px]" : "h-48")}
        />
      </div>
    );
  }
  const isAll = tab === "all";
  const columnSpecs = isAll
    ? PROJECT_PAGES_ALL_EDITABLE_COLUMN_SPECS
    : tab === "existing-vs-new"
      ? PROJECT_PAGES_EXISTING_COLUMN_SPECS
      : PROJECT_PAGES_BY_TAG_COLUMN_SPECS;
  return (
    <div data-pages-section={block}>
      <SkeletonTableFrame
        columnSpecs={columnSpecs}
        rows={isAll ? 8 : 6}
        density="compact"
        pagination={isAll}
      />
    </div>
  );
}

export function ProjectPagesLoading({ tab }: Readonly<{ tab?: string }>) {
  const search = useSearchParams();
  const id = resolveProjectPagesTab(tab ?? search.get("tab"));
  const blocks = projectPagesBlocks[id];
  return (
    <PageContent>
      <LoadingStatus />
      <div aria-busy="true" className="min-w-0">
        <div
          aria-hidden
          className="flex min-w-0 max-w-full flex-col gap-3 overflow-x-hidden"
          data-pages-blocks={blocks.join(" ")}
          data-pages-tab={id}
          inert
        >
          {blocks.map((block) => (
            <PagesBlockSkeleton key={block} block={block} tab={id} />
          ))}
        </div>
      </div>
    </PageContent>
  );
}
