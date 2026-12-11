"use client";

import type { SetupStepId } from "@/lib/getting-started/setup-steps";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

/**
 * Animates vertical reordering of checklist rows using FLIP when step completion shifts order.
 */
export function useChecklistReorderAnimation(orderedIds: readonly SetupStepId[]) {
  const listRef = useRef<HTMLOListElement | null>(null);
  const nodesRef = useRef<Map<SetupStepId, HTMLLIElement>>(new Map());
  const prevTopsRef = useRef<Map<SetupStepId, number>>(new Map());
  const prevOrderKeyRef = useRef("");
  const orderKey = orderedIds.join(",");

  const registerItem = useCallback(
    (id: SetupStepId) => (node: HTMLLIElement | null) => {
      if (node) nodesRef.current.set(id, node);
      else nodesRef.current.delete(id);
    },
    [],
  );

  const measureTops = useCallback(() => {
    const tops = new Map<SetupStepId, number>();
    for (const [id, node] of nodesRef.current) {
      tops.set(id, node.getBoundingClientRect().top);
    }
    return tops;
  }, []);

  useLayoutEffect(() => {
    const nextTops = measureTops();
    const prevOrderKey = prevOrderKeyRef.current;

    if (prevOrderKey !== "" && prevOrderKey !== orderKey) {
      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduced) {
        for (const [id, node] of nodesRef.current) {
          const prevTop = prevTopsRef.current.get(id);
          const nextTop = nextTops.get(id);
          if (
            prevTop === undefined ||
            nextTop === undefined ||
            !Number.isFinite(prevTop) ||
            !Number.isFinite(nextTop)
          ) {
            continue;
          }
          const deltaY = prevTop - nextTop;
          if (Math.abs(deltaY) > 0.5 && typeof node.animate === "function") {
            node.animate(
              [{ transform: `translateY(${deltaY}px)` }, { transform: "translateY(0)" }],
              { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
            );
          }
        }
      }
    }

    prevTopsRef.current = nextTops;
    prevOrderKeyRef.current = orderKey;
  }, [measureTops, orderKey]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      prevTopsRef.current = measureTops();
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [measureTops]);

  return { listRef, registerItem };
}
