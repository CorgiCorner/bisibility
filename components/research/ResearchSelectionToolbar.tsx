"use client";

import { Button } from "@/components/ui/Button";
import { WEAK_SPOT_MAX_KEYWORDS } from "@/lib/keyword-research/weak-spots";
import { BookmarkSimpleIcon as BookmarkSimple } from "@phosphor-icons/react/dist/csr/BookmarkSimple";
import { GlobeIcon as Globe } from "@phosphor-icons/react/dist/csr/Globe";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { XIcon as X } from "@phosphor-icons/react/dist/csr/X";
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { WeakSpotControls } from "./weak-spot-controls";

export function ResearchSelectionToolbar({
  onAdd,
  onClear,
  onSave,
  selectedKeywords,
  trackingMarketCount,
  weakSpots,
}: Readonly<{
  onAdd?: () => void;
  onClear: () => void;
  onSave: () => void;
  selectedKeywords: string[];
  trackingMarketCount: number;
  weakSpots?: WeakSpotControls;
}>) {
  const t = useTranslations("projectResearch.results");
  const weakT = useTranslations("projectResearch.weakSpots");
  const limitId = useId();
  const count = selectedKeywords.length;
  const overLimit = count > WEAK_SPOT_MAX_KEYWORDS;
  const checking = selectedKeywords.some((keyword) => weakSpots?.running?.has(keyword));

  return (
    <div
      className="@container grid gap-2 border-b border-border bg-accent-soft px-4 py-2.5 @4xl:grid-cols-[minmax(0,1fr)_auto] @4xl:items-center"
      data-testid="research-selection-toolbar"
    >
      <div
        className="flex min-w-0 items-center justify-between gap-2 @4xl:justify-start"
        data-testid="research-selection-summary"
      >
        <strong className="text-[12.5px] text-fg">{t("selected", { count })}</strong>
        <Button
          onClick={onClear}
          size="sm"
          startIcon={<X weight="regular" size={13} />}
          variant="ghost"
        >
          {t("clear")}
        </Button>
      </div>
      <div
        className="grid grid-cols-1 gap-2 @lg:grid-cols-2 @4xl:flex @4xl:items-stretch"
        data-testid="research-selection-actions"
      >
        <Button
          className="w-full @4xl:w-auto"
          onClick={onSave}
          size="sm"
          startIcon={<BookmarkSimple weight="regular" size={14} />}
          style={{
            "--control-background-color": "var(--bg-sidebar)",
            "--control-border": "1px solid var(--accent)",
            "--control-color": "var(--accent-hover)",
            "--control-hover-background-color": "var(--bg-sidebar)",
            "--control-hover-border": "1px solid var(--accent-hover)",
          }}
          variant="secondary"
        >
          {t("saveForLater", { count })}
        </Button>
        {weakSpots ? (
          <Button
            aria-describedby={overLimit ? limitId : undefined}
            className="w-full @4xl:w-auto"
            disabled={overLimit || weakSpots.busy}
            loading={checking}
            onClick={() => weakSpots.check(selectedKeywords)}
            size="sm"
            startIcon={<Globe weight="regular" size={14} />}
            variant="secondary"
          >
            {weakT("find", { count })}
          </Button>
        ) : null}
        <Button
          className="w-full @lg:last:odd:col-span-2 @4xl:w-auto"
          onClick={onAdd}
          size="sm"
          startIcon={<Plus weight="regular" size={14} />}
        >
          {t("addToTracking", { count })}
          {` ${t("checksPerRun", { count: count * trackingMarketCount })}`}
        </Button>
      </div>
      {weakSpots && overLimit ? (
        <p className="m-0 text-[12px] text-fg-muted @4xl:col-span-full" id={limitId}>
          {weakT("limit", { limit: WEAK_SPOT_MAX_KEYWORDS })}
        </p>
      ) : null}
    </div>
  );
}
