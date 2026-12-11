"use client";

import { useTranslations } from "next-intl";

export function FreeCheckRowCounter({
  limit,
  targetRows,
}: Readonly<{ limit: number; targetRows: number }>) {
  const t = useTranslations("onboarding.keywords.freeCheck");
  const overflow = Math.max(0, targetRows - limit);

  return (
    <p
      className={`m-0 mt-2 rounded-control border border-border bg-bg-subtle px-3 py-2 text-[12.5px] ${
        overflow > 0 ? "text-fg" : "text-fg-muted"
      }`}
      data-testid="free-first-check-row-counter"
    >
      {targetRows === 0
        ? t("empty", { limit })
        : overflow === 0
          ? t("withinLimit", { count: targetRows, limit })
          : t("overflow", { count: targetRows, limit, overflow })}
    </p>
  );
}
