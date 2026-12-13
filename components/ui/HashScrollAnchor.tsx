"use client";

import { useEffect, useRef } from "react";

function scrollToHashTarget(targetId: string, anchor: HTMLElement | null) {
  if (typeof window === "undefined") return;
  if (window.location.hash !== `#${targetId}`) return;
  const target = document.getElementById(targetId) ?? anchor?.parentElement;
  if (!target || typeof target.scrollIntoView !== "function") return;
  target.scrollIntoView({ behavior: "auto", block: "start" });
}

/** Scrolls an element into view once Suspense/async content mounts with a matching URL hash. */
export function HashScrollAnchor({ targetId }: Readonly<{ targetId: string }>) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    let cancelledByUser = false;
    const cancel = () => {
      cancelledByUser = true;
    };
    const run = () => {
      if (cancelledByUser) return;
      scrollToHashTarget(targetId, ref.current);
    };

    const frame = window.requestAnimationFrame(run);
    const timers = [120, 350, 700].map((delay) => window.setTimeout(run, delay));
    window.addEventListener("hashchange", run);
    window.addEventListener("wheel", cancel, { passive: true, once: true });
    window.addEventListener("touchstart", cancel, { passive: true, once: true });

    let observer: ResizeObserver | null = null;
    let stopObserverTimer: number | undefined;
    if (typeof ResizeObserver === "function" && document.body) {
      observer = new ResizeObserver(run);
      observer.observe(document.body);
      stopObserverTimer = window.setTimeout(() => observer?.disconnect(), 1800);
    }

    return () => {
      window.cancelAnimationFrame(frame);
      for (const timer of timers) window.clearTimeout(timer);
      if (stopObserverTimer !== undefined) window.clearTimeout(stopObserverTimer);
      observer?.disconnect();
      window.removeEventListener("hashchange", run);
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchstart", cancel);
    };
  }, [targetId]);

  return <span aria-hidden className="pointer-events-none sr-only" ref={ref} />;
}
