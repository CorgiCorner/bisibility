"use client";

import { dataTableViewportHeight } from "@/components/ui/data-table/data-table-density";
import type { DataTableDensity } from "@/components/ui/data-table/data-table-types";
import { cn } from "@/lib/ui/cn";
import type { ReactNode } from "react";

const topVariable = "--rank-tracker-table-top";
const minimumRows = 3;

function observeTablePosition(node: HTMLDivElement | null) {
  if (!node) return;
  const viewport = node.ownerDocument.defaultView;
  if (!viewport) return;

  const update = () => {
    // Use the document position so scrolling never changes the table height.
    const top = Math.max(0, Math.ceil(node.getBoundingClientRect().top + viewport.scrollY));
    const value = `${top}px`;
    if (node.style.getPropertyValue(topVariable) !== value) {
      node.style.setProperty(topVariable, value);
    }
  };
  update();

  // Banners and report controls can change the table's position after mount.
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
  for (let element = node.parentElement; observer && element; element = element.parentElement) {
    observer.observe(element);
  }
  viewport.addEventListener("resize", update);
  return () => {
    observer?.disconnect();
    viewport.removeEventListener("resize", update);
  };
}

export function KeywordTableViewportFrame({
  children,
  className,
  density = "standard",
  testId,
}: Readonly<{
  children: ReactNode;
  className?: string;
  density?: DataTableDensity;
  testId?: string;
}>) {
  const minHeight = dataTableViewportHeight({
    density,
    maxRows: minimumRows,
    rows: minimumRows,
  });
  return (
    <div
      className={cn("w-full min-w-0 max-w-full overflow-hidden", className)}
      data-testid={testId}
      ref={observeTablePosition}
      style={{
        height: `calc(100dvh - var(${topVariable}, 16rem) - 1.5rem)`,
        // Allow the pagination footer to wrap on narrow screens.
        minHeight: `calc(${minHeight}px + 2rem)`,
      }}
    >
      {children}
    </div>
  );
}
