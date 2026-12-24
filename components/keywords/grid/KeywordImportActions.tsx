"use client";

import { ProjectReadOnlyTooltip } from "@/components/shell/ProjectWriteModeNotices";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import { ButtonGroup } from "@/components/ui/ButtonGroup";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { menuSelectPaperStyle } from "@/components/ui/MenuSelect";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { UploadSimpleIcon as UploadSimple } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useTranslations } from "next-intl";
import { useState } from "react";

type KeywordImportActionsProps = {
  importPending: boolean;
  onImportCsv: () => void;
  /** Omitted while Search Console is not connected; CSV is then the only import source. */
  onImportSearchConsole?: () => void;
  searchConsoleDisabled: boolean;
};

/** The empty tracker's import sources. Adding by hand is the primary action in the header. */
export function KeywordImportActions({
  importPending,
  onImportCsv,
  onImportSearchConsole,
  searchConsoleDisabled,
}: Readonly<KeywordImportActionsProps>) {
  const t = useTranslations("projectRankTracker.list.empty");
  const toolbarT = useTranslations("projectRankTracker.list.toolbar");
  const { readOnly } = useProjectWriteMode();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  if (!onImportSearchConsole) {
    return (
      <ProjectReadOnlyTooltip>
        <Button disabled={readOnly} onClick={onImportCsv} variant="secondary">
          {t("importCsv")}
        </Button>
      </ProjectReadOnlyTooltip>
    );
  }

  return (
    <>
      <ProjectReadOnlyTooltip>
        <ButtonGroup aria-label={toolbarT("import")} variant="secondary">
          <Button
            disabled={readOnly || searchConsoleDisabled}
            loading={importPending}
            loadingLabel={t("findingQueries")}
            onClick={onImportSearchConsole}
            variant="secondary"
          >
            {t("fromSearchConsole")}
          </Button>
          <Button
            aria-expanded={Boolean(anchor)}
            aria-haspopup="menu"
            aria-label={toolbarT("import")}
            className="w-9 min-w-0 px-0"
            disabled={readOnly}
            onClick={(event) => setAnchor(event.currentTarget)}
            startIcon={<CaretDown aria-hidden size={13} weight="regular" />}
            variant="secondary"
          />
        </ButtonGroup>
      </ProjectReadOnlyTooltip>
      <Menu
        align="end"
        anchorEl={anchor}
        contentProps={{ style: menuSelectPaperStyle }}
        listProps={{ "aria-label": toolbarT("import") }}
        onClose={() => setAnchor(null)}
        open={Boolean(anchor)}
      >
        <MenuItem
          disabled={readOnly}
          leadingIcon={<UploadSimple size={15} weight="regular" />}
          onSelect={() => {
            setAnchor(null);
            onImportCsv();
          }}
        >
          {t("importCsv")}
        </MenuItem>
      </Menu>
    </>
  );
}
