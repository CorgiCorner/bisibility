"use client";

import { HistoryTime } from "@/components/keyword-detail-history/HistoryTime";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FieldLabel";
import { Modal } from "@/components/ui/Modal";
import type { KeywordDetailQuality } from "@/lib/keyword-detail/quality-model";
import { ChartLineIcon as ChartLine } from "@phosphor-icons/react/dist/csr/ChartLine";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { KeywordCheckProvider } from "./KeywordCheckProvider";
import { KeywordDetailComparison } from "./KeywordDetailComparison";

export function KeywordDetailRankEvidence({
  quality,
  timeZone,
}: Readonly<{ quality: KeywordDetailQuality; timeZone: string }>) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("projectRankTracker.keywordDetail.quality");
  const history = useTranslations("projectRankTracker.keywordDetail.recordedHistory");
  const format = useFormatter();
  const { current, baseline, comparison } = quality.rankQuality;
  return (
    <>
      <Button
        variant="outline"
        size="xs"
        className="w-fit justify-self-start"
        onClick={() => setOpen(true)}
      >
        {t("measurementDetails")}
      </Button>
      <Modal
        contentClassName="pt-2"
        footer={
          <FormField className="text-sm text-fg-muted" label={t("asOf")}>
            <span className="font-medium tabular-nums text-fg">
              <HistoryTime value={quality.asOf} timeZone={timeZone} />
            </span>
          </FormField>
        }
        footerClassName="justify-start"
        open={open}
        onClose={() => setOpen(false)}
        title={t("measurementDetails")}
      >
        <div className="grid gap-4 text-sm">
          {!current ? (
            <EmptyState
              compact
              icon={<ChartLine aria-hidden size={19} weight="regular" />}
              title={t("measurementEmptyTitle")}
              description={t("measurementEmptyDescription")}
            />
          ) : current.evidence !== "positive" ? (
            <KeywordDetailComparison quality={quality} timeZone={timeZone} />
          ) : null}
          {current ? (
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <FormField className="text-fg-muted" label={t("observed")}>
                <span className="text-fg">
                  <HistoryTime value={current.observedAt} timeZone={timeZone} />
                </span>
              </FormField>
              <FormField className="text-fg-muted" label={t("recorded")}>
                <span className="text-fg">
                  <HistoryTime value={current.recordedAt} timeZone={timeZone} />
                </span>
              </FormField>
            </div>
          ) : null}
          {comparison === "comparable" && baseline ? (
            <FormField className="text-fg-muted" label={t("baseline")}>
              <span className="text-fg">
                {baseline.evidence === "positive" && baseline.position !== null
                  ? history("rank", { position: format.number(baseline.position) })
                  : history(`evidence.${baseline.evidence}`)}
                <span className="block text-fg-muted">
                  <HistoryTime value={baseline.observedAt} timeZone={timeZone} />
                </span>
              </span>
            </FormField>
          ) : null}
          {quality.best && quality.best.qualifyingCount > 1 ? (
            <div data-testid="keyword-detail-retained-best" className="border-t border-border pt-3">
              <p className="m-0 text-xs text-fg-muted">
                {t(
                  quality.best.definitionOrigin === "current_definition"
                    ? "bestCurrentDefinition"
                    : "bestLastKnownDefinition",
                  { position: quality.best.position },
                )}
              </p>
              <p className="m-0 mt-1 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-fg">
                <HistoryTime value={quality.best.observedAt} timeZone={timeZone} />
                <span className="text-fg-muted">
                  <KeywordCheckProvider provider={quality.best.provider} />
                </span>
                <span className="text-fg-muted">
                  {t("bestCount", { count: quality.best.qualifyingCount })}
                </span>
              </p>
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
