"use client";

import { PageContent } from "@/components/shell/PageContent";
import { SkeletonBar, SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import {
  type AiVisibilityTabId,
  resolveAiVisibilityTab,
} from "@/lib/ai-tracking/ai-visibility-tabs";
import { cn } from "@/lib/ui/cn";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { aiVisibilityBlocks, aiVisibilityRunsBlocks } from "./ai-visibility-layout";
import {
  AiVisibilityEnginesTable,
  AiVisibilityHistorySkeleton,
  AiVisibilitySearchConsoleSkeleton,
  StatTileSkeletonCard,
} from "./LoadingPrimitives";

const TAB_ORDER: readonly AiVisibilityTabId[] = [
  "overview",
  "prompts",
  "research",
  "sources",
  "engines",
];

function Section({ name, tab }: Readonly<{ name: string; tab: AiVisibilityTabId }>) {
  if (name === "tabs") {
    const showHeaderActions = tab === "overview" || tab === "prompts";
    return (
      <div
        className="flex min-w-0 flex-col gap-y-2 md:flex-row md:items-end md:justify-between md:gap-x-3"
        data-visibility-section={name}
      >
        <div className="w-full overflow-x-auto border-b border-border md:w-auto md:max-w-full md:flex-1">
          <div className="flex w-max items-center gap-1">
            {TAB_ORDER.map((tabId) => (
              <div
                key={tabId}
                className={cn(
                  "-mb-px border-b-2 px-3.5 py-2",
                  tabId === tab ? "border-accent" : "border-transparent",
                )}
              >
                <SkeletonBar className="h-5 w-16" />
              </div>
            ))}
          </div>
        </div>
        {showHeaderActions ? (
          <div className="flex items-center gap-2 pb-2" data-visibility-header-actions="">
            <SkeletonBar className="h-8 w-24" />
            <SkeletonBar className="h-8 w-28" />
          </div>
        ) : null}
      </div>
    );
  }
  if (name === "lead") {
    return (
      <div data-visibility-section={name}>
        <SkeletonBar className="h-5 w-2/3 max-w-3xl" />
      </div>
    );
  }
  if (name === "stats") {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-visibility-section={name}>
        {["one", "two", "three", "four"].map((key) => (
          <StatTileSkeletonCard key={key} />
        ))}
      </div>
    );
  }
  if (name === "searchConsole") return <AiVisibilitySearchConsoleSkeleton />;
  if (name === "tiles") {
    return (
      <div className="flex flex-col gap-4" data-visibility-section={name}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {["one", "two", "three"].map((key) => (
            <StatTileSkeletonCard captionClassName="h-[1lh] w-32 text-ui-micro" key={key} />
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3].map((pill) => (
            <SkeletonBar key={pill} className="h-8 w-24" />
          ))}
        </div>
      </div>
    );
  }
  if (name === "groupToggle") {
    return (
      <div className="flex justify-end" data-visibility-section={name}>
        <SkeletonBar className="h-8 w-36" />
      </div>
    );
  }
  if (name === "filters") {
    if (tab === "sources" || tab === "overview") {
      return (
        <div className="flex flex-wrap items-center gap-2" data-visibility-section={name}>
          <SkeletonBar className="h-8 w-36" />
          <SkeletonBar className="h-8 w-32" />
          <SkeletonBar className="h-8 w-32" />
          <SkeletonBar className="h-8 w-28" />
        </div>
      );
    }
    return (
      <div
        className="flex flex-wrap items-center gap-2 rounded-card border border-border bg-bg-elev p-3"
        data-visibility-section={name}
      >
        <SkeletonBar className="h-8 w-44" />
        <SkeletonBar className="h-8 w-32" />
        <SkeletonBar className="h-8 w-28" />
        <SkeletonBar className="ml-auto h-8 w-24" />
      </div>
    );
  }
  if (name === "trend") {
    return (
      <div
        className="grid gap-3 rounded-card border border-border bg-bg-elev p-4"
        data-visibility-section={name}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SkeletonBar className="h-4 w-40" />
          <SkeletonBar className="h-7 w-28" />
        </div>
        <SkeletonBar radius="card" className="h-52 w-full" />
      </div>
    );
  }
  if (name === "providers") {
    return (
      <div className="grid gap-4 md:grid-cols-2" data-visibility-section={name}>
        {["providers", "routing"].map((key) => (
          <div className="grid gap-3 rounded-card border border-border bg-bg-elev p-4" key={key}>
            <SkeletonBar className="h-4 w-36" />
            <SkeletonBar className="h-3 w-56" />
            <SkeletonBar className="h-20 w-full" />
          </div>
        ))}
      </div>
    );
  }
  if (name === "insight" || name === "lookup") {
    return (
      <div
        className="grid gap-2.5 rounded-card border border-border bg-bg-elev p-4"
        data-visibility-section={name}
      >
        <SkeletonBar className="h-4 w-44" />
        <SkeletonBar className="h-10 w-full" />
      </div>
    );
  }
  if (name === "brands" || name === "engines" || name === "spellings" || name === "results") {
    if (tab === "overview" && name !== "results") {
      return (
        <section className="grid gap-3" data-visibility-section={name}>
          <div
            className="flex flex-wrap items-start justify-between gap-3"
            data-overview-header={name}
          >
            <div className="grid gap-1">
              <SkeletonBar className="h-4.5 w-40" />
              {name !== "engines" ? <SkeletonBar className="h-3 w-64 max-w-full" /> : null}
            </div>
            {name === "brands" ? (
              <div className="flex flex-wrap gap-2">
                <SkeletonBar className="h-8.5 w-24" />
                <SkeletonBar className="h-8.5 w-28" />
              </div>
            ) : name === "engines" ? (
              <SkeletonBar className="h-8.5 w-28" />
            ) : null}
          </div>
          <SkeletonTableFrame
            columns={name === "brands" ? 6 : 4}
            rows={name === "spellings" ? 3 : 4}
            density="compact"
          />
        </section>
      );
    }
    return (
      <div
        className="grid gap-3 rounded-card border border-border bg-bg-elev p-4"
        data-visibility-section={name}
      >
        <SkeletonBar className="h-4 w-40" />
        <SkeletonBar className="h-10 w-full" />
        <SkeletonBar className="h-10 w-5/6" />
      </div>
    );
  }
  if (name === "plan") {
    return (
      <div
        className="grid gap-3 rounded-card border border-border bg-bg-elev p-4 lg:col-start-3"
        data-visibility-section={name}
      >
        <SkeletonBar className="h-4 w-32" />
        <SkeletonBar className="h-3 w-56" />
        <SkeletonBar className="h-9 w-full" />
        <SkeletonBar className="h-9 w-28" />
      </div>
    );
  }
  if (name === "history") return <AiVisibilityHistorySkeleton />;
  if (tab === "engines") {
    return (
      <section className="grid gap-3" data-visibility-section={name}>
        <SkeletonBar className="h-5 w-44" data-engines-heading="" />
        <AiVisibilityEnginesTable />
      </section>
    );
  }
  return (
    <section
      className={cn(tab === "sources" && "min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-1")}
      data-visibility-section={name}
    >
      <SkeletonTableFrame
        columns={tab === "prompts" ? 7 : 5}
        rows={6}
        density="compact"
        showRowSubtitle
      />
    </section>
  );
}

export function AiVisibilityRouteLoading({ tab, view }: Readonly<{ tab?: string; view?: string }>) {
  const t = useTranslations("shared");
  const search = useSearchParams();
  const id = resolveAiVisibilityTab(tab ?? search.get("tab"));
  const blocks =
    id === "prompts" && (view ?? search.get("view")) === "runs"
      ? aiVisibilityRunsBlocks
      : aiVisibilityBlocks[id];
  const mainBlocks =
    id === "sources" ? blocks.filter((b) => b !== "table" && b !== "plan") : blocks;

  return (
    <>
      <span role="status" className="sr-only">
        {t("businessLocations.loading")}
      </span>
      <PageContent aria-busy="true" className="flex flex-col" variant="section">
        <div
          aria-hidden
          className={
            id === "prompts" ? "flex min-w-0 flex-col gap-4" : "flex min-w-0 flex-col gap-5"
          }
          data-visibility-blocks={blocks.join(" ")}
          data-visibility-tab={id}
          data-visibility-view={
            id === "prompts" && (view ?? search.get("view")) === "runs" ? "runs" : undefined
          }
          inert
        >
          {mainBlocks.map((block) => (
            <Section key={block} name={block} tab={id} />
          ))}
          {id === "sources" ? (
            <div className="grid items-start gap-4 lg:grid-cols-3">
              <Section name="plan" tab={id} />
              <Section name="table" tab={id} />
            </div>
          ) : null}
        </div>
      </PageContent>
    </>
  );
}
