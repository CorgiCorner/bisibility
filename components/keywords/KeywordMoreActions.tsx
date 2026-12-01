"use client";

import { RowActionsMenu } from "@/components/ui/RowActionsMenu";
import { useTranslations } from "next-intl";

export function KeywordMoreActions({
  canUpdateKeyword,
  editing,
  onExport,
  onToggleEdit,
}: Readonly<{
  canUpdateKeyword: boolean;
  editing: boolean;
  onExport: () => void;
  onToggleEdit: () => void;
}>) {
  const t = useTranslations("projectRankTracker.keywordDetail.actions");
  return (
    <RowActionsMenu
      ariaLabel={t("moreActions")}
      size="sm"
      items={[
        ...(canUpdateKeyword
          ? [{ label: editing ? t("closeEditor") : t("edit"), onSelect: onToggleEdit }]
          : []),
        { label: t("exportCsv"), onSelect: onExport },
      ]}
    />
  );
}
