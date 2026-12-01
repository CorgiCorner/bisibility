"use client";

import { useEffect, useState } from "react";

export function useScrollEdges(axis: "horizontal" | "vertical" = "horizontal") {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  // Synchronize the fade with scroll, resize and changing content.
  useEffect(() => {
    const row = scroller;
    if (!row) return;
    const vertical = axis === "vertical";
    const update = () => {
      const offset = vertical ? row.scrollTop : row.scrollLeft;
      const extent = vertical
        ? row.scrollHeight - row.clientHeight
        : row.scrollWidth - row.clientWidth;
      const start = offset > 1;
      const end = extent - offset > 1;
      setEdges((previous) =>
        previous.start === start && previous.end === end ? previous : { start, end },
      );
    };
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const observe = () => {
      resize?.disconnect();
      resize?.observe(row);
      for (const child of row.children) resize?.observe(child);
      update();
    };
    const mutation = new MutationObserver(observe);
    mutation.observe(row, { childList: true, subtree: true, characterData: true });
    row.addEventListener("scroll", update, { passive: true });
    observe();
    return () => {
      row.removeEventListener("scroll", update);
      mutation.disconnect();
      resize?.disconnect();
    };
  }, [axis, scroller]);

  return { edges, setScroller };
}
