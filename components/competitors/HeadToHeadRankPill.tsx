"use client";

import { cn } from "@/lib/ui/cn";
import { useTranslations } from "next-intl";

type HeadToHeadRankPillProps = {
  confirmedAbsent?: boolean;
  isOwn?: boolean;
  rank: number | null;
};

export function HeadToHeadRankPill({
  confirmedAbsent = false,
  isOwn = false,
  rank,
}: Readonly<HeadToHeadRankPillProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const gapT = useTranslations("projectCompetitors.ui.gapToolbar");

  if (rank === null) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-control px-1.5 py-0.5 font-sans text-[11.5px] tabular-nums",
          confirmedAbsent ? "bg-bg-sunken text-fg-muted" : "text-fg-muted",
        )}
        title={confirmedAbsent ? gapT("notInTop10") : undefined}
      >
        {t("notAvailable")}
      </span>
    );
  }

  let tone = "bg-bg-sunken text-fg-muted";
  if (rank <= 3) {
    tone = isOwn ? "bg-green-text/10 text-green-text" : "bg-bg-subtle text-fg";
  } else if (rank <= 10) {
    tone = isOwn ? "bg-accent-solid/10 text-accent-text" : "bg-bg-sunken text-fg";
  }

  return (
    <span
      className={cn(
        "inline-flex min-w-8 items-center justify-center rounded-control px-1.5 py-0.5 font-sans text-[12px] font-semibold tabular-nums",
        tone,
      )}
    >
      {t("rank", { rank })}
    </span>
  );
}
