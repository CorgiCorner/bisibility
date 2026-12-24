"use client";

import { useNativeUsageFormat } from "@/components/cost-estimate/useNativeUsageFormat";
import { bulkDeleteButtonStyle } from "@/components/keywords/grid/bulk-action-styles";
import { KeywordResearchAction } from "@/components/keywords/KeywordResearchAction";
import { type RegisteredCommand, useRegisterCommands } from "@/components/shell/command-registry";
import { Button } from "@/components/ui/Button";
import { FloatingSelectionBar } from "@/components/ui/FloatingSelectionBar";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { menuSelectPaperStyle } from "@/components/ui/MenuSelect";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import { Tooltip } from "@/components/ui/Tooltip";
import type { NativeUsageEstimate } from "@/lib/cost-estimate/native-usage";
import { appPath } from "@/lib/routing/app-path";
import type { SavedKeywordRow } from "@/lib/saved-keywords/model";
import { DotsThreeIcon as DotsThree } from "@phosphor-icons/react/dist/csr/DotsThree";
import { DownloadSimpleIcon as DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { MagnifyingGlassIcon as MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { TrashIcon as Trash } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { downloadSavedKeywordsCsv } from "./saved-keywords-export";

export function SavedKeywordsToolbar({
  onSearchChange,
  projectRef,
  rows,
  search,
  separated = true,
}: Readonly<{
  onSearchChange: (value: string) => void;
  projectRef: string;
  rows: readonly SavedKeywordRow[];
  search: string;
  separated?: boolean;
}>) {
  const t = useTranslations("projectRankTracker.keywordImport.management.saved");
  const toolbarT = useTranslations("projectRankTracker.list.toolbar");
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const savedCommands = useMemo<RegisteredCommand[]>(() => {
    const cmds: RegisteredCommand[] = [
      {
        id: "sk-filter",
        label: t("filter"),
        scope: "saved-keywords",
        hint: t("filterHint"),
        run: () => searchInputRef.current?.focus(),
      },
    ];
    if (rows.length > 0) {
      cmds.push({
        id: "sk-export",
        label: t("export"),
        scope: "saved-keywords",
        hint: t("downloadCsv"),
        run: () => downloadSavedKeywordsCsv(rows),
      });
    }
    return cmds;
  }, [rows, t]);
  const savedRegisterRef = useRegisterCommands(savedCommands);

  return (
    <div
      className={`flex flex-wrap items-center gap-2 px-4 py-3 ${separated ? "border-b border-border" : ""}`}
    >
      <ToolbarSearch
        className="min-w-0 flex-1 basis-44"
        id="saved-keywords-filter"
        inputRef={searchInputRef}
        label={t("filterLabel")}
        onChange={onSearchChange}
        placeholder={t("filterPlaceholder")}
        value={search}
        variant="outlined"
      />
      <Tooltip content={toolbarT("moreActions")}>
        <Button
          aria-expanded={Boolean(anchor)}
          aria-haspopup="menu"
          aria-label={toolbarT("moreActions")}
          className="w-8.5 min-w-0 px-0"
          onClick={(event) => setAnchor(event.currentTarget)}
          size="sm"
          startIcon={<DotsThree aria-hidden size={16} weight="regular" />}
          variant="outline"
        />
      </Tooltip>
      <Menu
        align="end"
        anchorEl={anchor}
        contentProps={{ style: menuSelectPaperStyle }}
        listProps={{ "aria-label": toolbarT("moreActions") }}
        onClose={() => setAnchor(null)}
        open={Boolean(anchor)}
      >
        <MenuItem
          disabled={rows.length === 0}
          leadingIcon={<DownloadSimple size={15} weight="regular" />}
          onSelect={() => {
            setAnchor(null);
            downloadSavedKeywordsCsv(rows);
          }}
        >
          {t("export")}
        </MenuItem>
        <MenuItem
          component={Link}
          href={appPath(projectRef, "keyword-research")}
          leadingIcon={<MagnifyingGlass size={15} weight="regular" />}
          onSelect={() => setAnchor(null)}
        >
          {t("findMore")}
        </MenuItem>
      </Menu>
      <span aria-hidden hidden ref={savedRegisterRef} />
    </div>
  );
}

export function SavedKeywordsBulkBar({
  canDelete,
  canTrack,
  count,
  nativeUsage,
  onClear,
  onRemove,
  onTrack,
  projectRef,
  selectedRows,
  removeDisabledReason,
  trackDisabledReason,
}: Readonly<{
  canDelete: boolean;
  canTrack: boolean;
  count: number;
  nativeUsage: NativeUsageEstimate | null;
  onClear: () => void;
  onRemove: () => void;
  onTrack: () => void;
  projectRef: string;
  selectedRows: readonly SavedKeywordRow[];
  removeDisabledReason?: string;
  trackDisabledReason?: string;
}>) {
  const bulkT = useTranslations("projectRankTracker.keywordImport.management.bulk");
  const usage = useNativeUsageFormat();
  const t = useTranslations("projectRankTracker.keywordImport.management.saved");
  const quota = nativeUsage?.unit === "units";
  const known = nativeUsage != null && nativeUsage.quantity !== null && nativeUsage.unit !== null;
  const cost = (nativeUsage?.quantity ?? 0) / 100;
  const usageText = usage.format(nativeUsage);
  const summary = trackDisabledReason
    ? undefined
    : !known
      ? t("trackingUnavailable", { count })
      : quota
        ? t("trackingAllUsage", { count, usage: usageText })
        : t("trackingAll", { cost, count });
  const researchRow = count === 1 && selectedRows.length === 1 ? selectedRows[0] : undefined;
  return (
    <FloatingSelectionBar
      ariaLabel={t("toolbar")}
      clearLabel={t("clear")}
      clearTooltip={bulkT("clearTooltip")}
      count={count}
      countLabel={t("selected", { count })}
      onClear={onClear}
    >
      {canTrack ? (
        <Tooltip content={trackDisabledReason ?? summary} semantics="description">
          <Button
            aria-disabled={trackDisabledReason ? "true" : undefined}
            className="!pointer-events-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-solid"
            onClick={() => {
              if (!trackDisabledReason) onTrack();
            }}
            size="xs"
          >
            {t("track", { count })}
          </Button>
        </Tooltip>
      ) : null}
      <KeywordResearchAction
        projectRef={projectRef}
        selection={
          researchRow ? { keyword: researchRow.text, location: researchRow.location } : null
        }
      />
      {canDelete ? (
        <Tooltip content={removeDisabledReason ?? t("removeTooltip")} semantics="description">
          <Button
            aria-disabled={removeDisabledReason ? "true" : undefined}
            className="!pointer-events-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-solid"
            onClick={() => {
              if (!removeDisabledReason) onRemove();
            }}
            size="xs"
            startIcon={<Trash weight="regular" size={15} />}
            style={bulkDeleteButtonStyle}
            variant="secondary"
          >
            {t("remove")}
          </Button>
        </Tooltip>
      ) : null}
    </FloatingSelectionBar>
  );
}
