"use client";

import { useScrollEdges } from "@/components/ui/use-scroll-edges";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

export function AppHeaderToolbar({
  context,
  children,
}: Readonly<{
  context?: ReactNode;
  children: ReactNode;
}>) {
  const t = useTranslations("shell.header");
  const { edges, setScroller } = useScrollEdges();
  return (
    <div
      className="relative col-start-3 row-start-1 min-w-0 max-sm:has-[[data-header-context]:not(:empty)]:col-span-4 max-sm:has-[[data-header-context]:not(:empty)]:col-start-1 max-sm:has-[[data-header-context]:not(:empty)]:row-start-2 sm:flex-1"
      data-header-toolbar=""
    >
      <section
        aria-label={t("toolbar")}
        className="min-w-0 overflow-x-auto overscroll-x-contain [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-solid [&::-webkit-scrollbar]:hidden"
        data-header-scroll=""
        ref={setScroller}
        tabIndex={edges.start || edges.end ? 0 : undefined}
      >
        <div className="flex w-max min-w-full items-center gap-3 px-1 py-1">
          <div
            className="flex flex-none items-center whitespace-nowrap empty:hidden"
            data-header-context=""
          >
            {context}
          </div>
          {children}
        </div>
      </section>
      {edges.start ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-4 bg-linear-to-r from-bg-sidebar to-transparent"
          data-scroll-fade="start"
        />
      ) : null}
      {edges.end ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-4 bg-linear-to-l from-bg-sidebar to-transparent"
          data-scroll-fade="end"
        />
      ) : null}
    </div>
  );
}
