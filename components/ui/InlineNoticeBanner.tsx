"use client";

import { InfoIcon as Info } from "@phosphor-icons/react/dist/ssr/Info";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./InlineNoticeBanner.module.css";

export function InlineNoticeBanner({
  children,
  link,
  testId,
  fullText,
  regionLabel,
  live = true,
  bordered = true,
}: Readonly<{
  children: ReactNode;
  link?: { href: string; label: string };
  testId?: string;
  fullText?: string;
  regionLabel?: string;
  live?: boolean;
  bordered?: boolean;
}>) {
  const viewportRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState<boolean | null>(null);
  const label = regionLabel?.trim() || fullText?.trim();

  // Re-measure whenever copy or container width changes so marquee activates at any breakpoint.
  // biome-ignore lint/correctness/useExhaustiveDependencies: ResizeObserver handles layout, while copy props trigger re-measurement on text updates.
  useEffect(() => {
    const viewport = viewportRef.current;
    const measure = measureRef.current;
    if (!viewport || !measure) return;
    const update = () => {
      if (viewport.clientWidth <= 0) return;
      setOverflows(measure.scrollWidth > viewport.clientWidth + 1);
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [children, fullText]);

  return (
    <div
      className={`${styles.banner} flex min-w-0 items-center gap-3 ${bordered ? "border-b border-border " : ""}bg-bg-elev px-3 py-2 sm:px-4`}
      data-scroll={overflows === null ? undefined : overflows ? "true" : "false"}
      data-testid={testId}
      role={live ? "status" : undefined}
      style={
        {
          "--notice-scroll-duration": `${Math.max(14, (fullText?.length ?? 0) / 6)}s`,
        } as CSSProperties
      }
    >
      <Info weight="regular" aria-hidden className="shrink-0 text-fg-muted" size={16} />
      <section
        ref={viewportRef}
        className={`${styles.viewport} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-solid`}
        aria-label={label}
        role={label ? "region" : undefined}
        tabIndex={label ? 0 : undefined}
        title={fullText}
      >
        <div className={`bv-marquee-track ${styles.track}`}>
          <p className={styles.copy}>
            <span ref={measureRef} className={styles.measure}>
              {children}
            </span>
          </p>
          <p aria-hidden className={`${styles.copy} ${styles.duplicate}`}>
            {children}
          </p>
        </div>
      </section>
      {link ? (
        <a
          className="max-w-[35%] shrink-0 truncate text-[12px] font-medium text-fg underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-solid"
          href={link.href}
          title={link.label}
        >
          {link.label}
        </a>
      ) : null}
    </div>
  );
}
