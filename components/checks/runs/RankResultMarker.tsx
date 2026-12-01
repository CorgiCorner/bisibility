"use client";
import { useDateDisplay } from "@/components/dates/DateFormatProvider";
import { StatusChip } from "@/components/ui/StatusChip";
import { Tooltip } from "@/components/ui/Tooltip";
import { formatDisplayDateTime } from "@/lib/dates/format";
import type { EvidenceProjection } from "@/lib/provider-evidence/projection/model";
import { useTranslations } from "next-intl";
export function RankResultMarker({
  evidence,
  position,
  compact = false,
}: {
  evidence: EvidenceProjection;
  position: number | null;
  compact?: boolean;
}) {
  const t = useTranslations("shared.rankEvidence");
  const display = useDateDisplay();
  const partial = evidence.result === "partial";
  const recovered = evidence.result === "recovered";
  if (!partial && !recovered) return null;
  const resultLabel =
    position === null ? t(partial ? "partialNoMatch" : "noMatch") : t("position", { position });
  const statusLabel = partial
    ? evidence.returnedDepth === null
      ? t("partialUnknownDepth")
      : t("partialDepth", { depth: evidence.returnedDepth })
    : t("recovered");
  const originalTime = t("originalTime", {
    date: `${formatDisplayDateTime(new Date(evidence.originalCheckedAt), display)} (${display.timeZone})`,
  });
  const costLabel =
    recovered && (evidence.cost === "unknown" || evidence.cost === "under_review")
      ? t("costUnknown")
      : null;
  const tone = partial ? "attention" : "positive";
  if (compact)
    return (
      <Tooltip
        content={
          <>
            <span aria-hidden="true" className="block">
              {resultLabel}. {statusLabel}.
            </span>
            {originalTime}
            {costLabel ? ` · ${costLabel}` : null}
          </>
        }
        openOnClick
        semantics="description"
      >
        <button
          type="button"
          aria-label={`${resultLabel}, ${statusLabel}`}
          className="grid min-w-0 max-w-full cursor-help justify-items-end gap-0.5 rounded-sm text-right text-xs leading-4 focus-visible:outline focus-visible:outline-accent-solid [&_[data-status-chip-tone]>span:last-child]:line-clamp-3"
          data-rank-evidence={evidence.result}
          onClick={(event) => event.stopPropagation()}
        >
          <span className="max-w-full truncate font-semibold tabular-nums">{resultLabel}</span>
          <StatusChip label={statusLabel} tone={tone} wrap />
        </button>
      </Tooltip>
    );
  return (
    <span
      className="grid min-w-0 gap-0.5 text-xs leading-4 text-fg [&_[data-status-chip-tone]]:h-auto [&_[data-status-chip-tone]]:min-h-5 [&_[data-status-chip-tone]]:whitespace-normal [&_[data-status-chip-tone]]:py-1"
      data-rank-evidence={evidence.result}
    >
      <span className="font-semibold tabular-nums">{resultLabel}</span>
      <StatusChip label={statusLabel} tone={tone} />
      <span className="text-fg-muted whitespace-normal break-words">{originalTime}</span>
      {costLabel ? <span className="text-fg-muted">{costLabel}</span> : null}
    </span>
  );
}
