"use client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TableFooter } from "@/components/ui/data-table/DataTableFooter";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CHECK_HISTORY_ANCHOR } from "@/lib/keyword-detail/check-log-navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { AttemptHistoryTable } from "./AttemptHistoryTable";
import { ObservationHistoryTable } from "./ObservationHistoryTable";
import { SectionChevron, useSectionDisclosure } from "./section-disclosure";
import type { useKeywordDetailHistory } from "./use-keyword-detail-history";
export function KeywordHistoryLog({
  state,
  timeZone,
  noMatchDepths,
  initiallyExpanded,
}: {
  state: ReturnType<typeof useKeywordDetailHistory>;
  timeZone: string;
  noMatchDepths?: Readonly<Record<string, number>>;
  initiallyExpanded: boolean;
}) {
  const t = useTranslations("projectRankTracker.keywordDetail.recordedHistory");
  const format = useFormatter();
  const { pages, page, stream, setStream, busy, loadMore, openSnapshot } = state;
  const [openOnEntry, setOpenOnEntry] = useState(initiallyExpanded);
  const { open, toggle } = useSectionDisclosure(`${CHECK_HISTORY_ANCHOR}:${stream}`, openOnEntry);
  return (
    <Card id={CHECK_HISTORY_ANCHOR} className="min-w-0 scroll-mt-4 rounded-card p-0" size="lg">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
        <div>
          <SectionTitle>{t("checksTitle")}</SectionTitle>
          <p className="m-0 mt-1 text-xs text-fg-muted">{t("checksDescription")}</p>
        </div>
        <div className="flex w-full min-w-0 items-center justify-between gap-4 sm:w-auto">
          <SegmentedControl
            ariaLabel={t("streamControl")}
            disabled={busy}
            fitContent
            size="toolbar"
            value={stream}
            onChange={(nextStream) => {
              if (nextStream === stream) return;
              setOpenOnEntry(false);
              setStream(nextStream);
            }}
            options={[
              { value: "observations", label: t("observations") },
              { value: "attempts", label: t("attempts") },
            ]}
          />
          <SectionChevron open={open} toggle={toggle} title={t("checksTitle")} />
        </div>
      </div>
      <div hidden={!open}>
        {stream === "observations" ? (
          <ObservationHistoryTable
            page={pages.observations}
            noMatchDepths={noMatchDepths}
            onOpen={(id) => void openSnapshot(id)}
            timeZone={timeZone}
          />
        ) : (
          <AttemptHistoryTable
            page={pages.attempts}
            readDiagnostics={state.readAttemptDiagnostics}
            timeZone={timeZone}
          />
        )}
        {page.totalCount > 0 || page.nextCursor || page.excludedUnknownTime > 0 ? (
          <TableFooter className="rounded-b-[calc(var(--radius-card)-1px)]">
            {page.totalCount > 0 ? (
              <span>
                {t("loadedCount", {
                  loaded: format.number(page.records.length),
                  total: format.number(page.totalCount),
                })}
              </span>
            ) : null}
            {page.nextCursor ? (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void loadMore()}>
                {t("loadMore")}
              </Button>
            ) : null}
            {page.excludedUnknownTime > 0 ? (
              <p className="m-0 basis-full">
                {t("excludedUnknownTime", { count: format.number(page.excludedUnknownTime) })}
              </p>
            ) : null}
          </TableFooter>
        ) : null}
      </div>
    </Card>
  );
}
