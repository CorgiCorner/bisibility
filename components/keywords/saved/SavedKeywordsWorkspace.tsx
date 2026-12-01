"use client";

import type { KeywordMarketDefault } from "@/components/keywords/KeywordMarketField";
import { RankTrackerTabs } from "@/components/rank-tracker/RankTrackerTabs";
import { ProjectReadOnlyTooltip } from "@/components/shell/ProjectWriteModeNotices";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import type { saveKeywords } from "@/lib/actions/saved-keyword";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { SavedKeywordsTable, type SavedKeywordsTableProps } from "./SavedKeywordsTable";
import { SaveKeywordDialog } from "./SaveKeywordDialog";

type SavedKeywordsWorkspaceProps = Omit<
  SavedKeywordsTableProps,
  "onCountChange" | "onSaveKeyword" | "total"
> & {
  defaultMarket: KeywordMarketDefault;
  initialSavedCount: number;
  saveKeywordsAction: typeof saveKeywords;
  trackedCount: number;
};

export function SavedKeywordsWorkspace({
  defaultMarket,
  initialSavedCount,
  saveKeywordsAction,
  trackedCount,
  ...tableProps
}: Readonly<SavedKeywordsWorkspaceProps>) {
  const t = useTranslations("projectRankTracker.keywordImport.management.saved");
  const { readOnly } = useProjectWriteMode();
  const router = useRouter();
  const [displayedCount, setDisplayedCount] = useState<{
    rows: SavedKeywordsTableProps["rows"];
    count: number;
  }>();
  const [saveOpen, setSaveOpen] = useState(false);
  const canSave = tableProps.canCreateKeyword && !readOnly;
  const savedCount =
    displayedCount?.rows === tableProps.rows ? displayedCount.count : initialSavedCount;
  const { rows } = tableProps;
  const handleCount = useCallback((count: number) => setDisplayedCount({ count, rows }), [rows]);
  const openSave = () => setSaveOpen(true);
  return (
    <section className="grid min-w-0 gap-4">
      <RankTrackerTabs
        activeTab="saved"
        actions={
          tableProps.canCreateKeyword ? (
            <ProjectReadOnlyTooltip focusable>
              <Button
                disabled={!canSave}
                onClick={openSave}
                size="sm"
                startIcon={<Plus aria-hidden size={15} weight="regular" />}
                variant="outline"
              >
                {t("saveKeyword")}
              </Button>
            </ProjectReadOnlyTooltip>
          ) : null
        }
        projectRef={tableProps.projectId}
        savedCount={savedCount}
        trackedCount={trackedCount}
      />
      <SavedKeywordsTable
        {...tableProps}
        onCountChange={handleCount}
        onSaveKeyword={canSave ? openSave : undefined}
        total={initialSavedCount}
      />
      <SaveKeywordDialog
        defaultMarket={defaultMarket}
        onClose={() => setSaveOpen(false)}
        onSaved={() => router.refresh()}
        open={canSave && saveOpen}
        projectId={tableProps.projectId}
        projectMarkets={tableProps.projectMarkets}
        saveKeywordsAction={saveKeywordsAction}
      />
    </section>
  );
}
