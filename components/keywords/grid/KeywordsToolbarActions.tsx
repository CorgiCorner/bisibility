"use client";

import { ProjectReadOnlyTooltip } from "@/components/shell/ProjectWriteModeNotices";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import { ButtonGroup } from "@/components/ui/ButtonGroup";
import { DataTableColumnsMenu } from "@/components/ui/data-table/DataTableColumnsMenu";
import { DataTableDensityMenu } from "@/components/ui/data-table/DataTableDensityMenu";
import type {
  DataTableColumn,
  DataTableDensity,
} from "@/components/ui/data-table/data-table-types";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { menuSelectPaperStyle } from "@/components/ui/MenuSelect";
import { Tooltip } from "@/components/ui/Tooltip";
import { trackKeywordAction } from "@/lib/analytics/product-interactions";
import type { KeywordRow } from "@/lib/queries/keywords";
import { ArrowClockwiseIcon as ArrowClockwise } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { DotsThreeIcon as DotsThree } from "@phosphor-icons/react/dist/csr/DotsThree";
import { DownloadSimpleIcon as DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FunnelIcon as Funnel } from "@phosphor-icons/react/dist/csr/Funnel";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { UploadSimpleIcon as UploadSimple } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { KeywordsToolbarButton } from "./KeywordsToolbarButton";

type KeywordsToolbarActionsProps = {
  columnOrder?: readonly string[];
  columnSizing: Record<string, number>;
  columns: readonly DataTableColumn<KeywordRow>[];
  columnVisibility: Record<string, boolean>;
  density: DataTableDensity;
  filterCount: number;
  id: string;
  onColumnSizingChange: (next: Record<string, number>) => void;
  onColumnOrderChange?: (next: readonly string[]) => void;
  onColumnVisibilityChange: (next: Record<string, boolean>) => void;
  onDensityChange: (density: DataTableDensity) => void;
  exportDisabled?: boolean;
  onOpenExport: () => void;
  onOpenFilters: () => void;
  onRefresh: () => void;
  refreshing: boolean;
};

export function KeywordsToolbarActions({
  columnOrder,
  columnSizing,
  columns,
  columnVisibility,
  density,
  filterCount,
  id,
  onColumnSizingChange,
  onColumnOrderChange,
  onColumnVisibilityChange,
  onDensityChange,
  exportDisabled,
  onOpenExport,
  onOpenFilters,
  onRefresh,
  refreshing,
}: Readonly<KeywordsToolbarActionsProps>) {
  const t = useTranslations("projectRankTracker.list.toolbar");
  const filterT = useTranslations("projectRankTracker.list.filterBar");
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const hasFilters = filterCount > 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-keywords-toolbar-actions="">
      <KeywordsToolbarButton
        showTooltip={false}
        label={t("filters")}
        labelFrom="always"
        onClick={onOpenFilters}
        startIcon={<Funnel aria-hidden weight="regular" size={15} />}
        style={{
          "--control-background-color": hasFilters ? "var(--accent-soft)" : "var(--bg-elev)",
          "--control-color": hasFilters ? "var(--accent)" : "var(--fg-muted)",
        }}
        variant="secondary"
      >
        {hasFilters ? (
          <span className="grid h-4 min-w-4 place-items-center rounded-full bg-accent-solid px-1 font-sans tabular-nums text-ui-micro text-accent-on-solid">
            {filterCount}
          </span>
        ) : null}
      </KeywordsToolbarButton>
      <DataTableColumnsMenu
        ariaLabel={t("display")}
        columnOrder={columnOrder}
        columnSizing={columnSizing}
        columns={columns}
        columnVisibility={columnVisibility}
        footerContent={<DataTableDensityMenu density={density} onDensityChange={onDensityChange} />}
        id={id}
        onColumnSizingChange={onColumnSizingChange}
        onColumnOrderChange={onColumnOrderChange}
        onColumnVisibilityChange={onColumnVisibilityChange}
      />
      <Tooltip content={t("moreActions")}>
        <Button
          aria-label={t("moreActions")}
          aria-expanded={Boolean(anchor)}
          aria-haspopup="menu"
          className="w-8.5 min-w-0 px-0"
          loading={refreshing}
          onClick={(event) => setAnchor(event.currentTarget)}
          size="sm"
          variant="outline"
          startIcon={<DotsThree aria-hidden size={16} weight="regular" />}
        />
      </Tooltip>
      <Menu
        align="end"
        anchorEl={anchor}
        contentProps={{ style: menuSelectPaperStyle }}
        listProps={{ "aria-label": t("moreActions") }}
        onClose={() => setAnchor(null)}
        open={Boolean(anchor)}
      >
        <MenuItem
          disabled={exportDisabled}
          leadingIcon={<DownloadSimple size={15} weight="regular" />}
          onSelect={() => {
            setAnchor(null);
            trackKeywordAction("export", "rank_tracker_toolbar");
            onOpenExport();
          }}
        >
          {t("export")}
        </MenuItem>
        <MenuItem
          leadingIcon={<ArrowClockwise size={15} weight="regular" />}
          onSelect={() => {
            setAnchor(null);
            onRefresh();
          }}
        >
          {filterT("refreshTable")}
        </MenuItem>
      </Menu>
    </div>
  );
}

export function RankTrackerAddKeyword({
  onAdd,
  onImport,
}: Readonly<{ onAdd: () => void; onImport?: () => void }>) {
  const t = useTranslations("projectRankTracker.list.toolbar");
  const { readOnly } = useProjectWriteMode();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const addButton = (
    <Button
      disabled={readOnly}
      onClick={() => {
        trackKeywordAction("add", "rank_tracker_toolbar");
        onAdd();
      }}
      size="sm"
      startIcon={<Plus aria-hidden size={15} weight="regular" />}
    >
      {t("addKeyword")}
    </Button>
  );

  if (!onImport) return <ProjectReadOnlyTooltip focusable>{addButton}</ProjectReadOnlyTooltip>;

  return (
    <>
      <ProjectReadOnlyTooltip focusable>
        <ButtonGroup aria-label={t("addOptions")}>
          {addButton}
          <Button
            aria-expanded={Boolean(anchor)}
            aria-haspopup="menu"
            aria-label={t("addOptions")}
            className="w-8.5 min-w-0 px-0"
            disabled={readOnly}
            onClick={(event) => setAnchor(event.currentTarget)}
            size="sm"
            startIcon={<CaretDown aria-hidden size={13} weight="regular" />}
          />
        </ButtonGroup>
      </ProjectReadOnlyTooltip>
      <Menu
        align="end"
        anchorEl={anchor}
        contentProps={{ style: menuSelectPaperStyle }}
        listProps={{ "aria-label": t("addOptions") }}
        onClose={() => setAnchor(null)}
        open={Boolean(anchor)}
      >
        <MenuItem
          disabled={readOnly}
          leadingIcon={<UploadSimple size={15} weight="regular" />}
          onSelect={() => {
            setAnchor(null);
            trackKeywordAction("import", "rank_tracker_toolbar");
            onImport();
          }}
        >
          {t("import")}
        </MenuItem>
      </Menu>
    </>
  );
}
