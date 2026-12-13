"use client";

import { Button } from "@/components/ui/Button";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { menuSelectPaperStyle } from "@/components/ui/MenuSelect";
import { Tooltip } from "@/components/ui/Tooltip";
import { UI_RADIUS_ROLES } from "@/lib/ui/design-role-tokens";
import { CalendarDotsIcon as CalendarDots } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { DotsThreeIcon as DotsThree } from "@phosphor-icons/react/dist/csr/DotsThree";
import { LinkSimpleIcon as LinkSimple } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { MagnifyingGlassIcon as MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import Link from "next/link";
import { useId, useState } from "react";

type BulkOverflowMenuProps = {
  canUpdateKeyword: boolean;
  loadingLabel: string;
  moreLabel: string;
  onOpenSchedule: () => void;
  onToggleTarget: () => void;
  readOnly: boolean;
  researchDisabledHint: string;
  researchHref: string | null;
  researchLabel: string;
  scheduleLabel: string;
  scheduleLoading: boolean;
  targetLabel: string;
};

const itemStyle = { borderRadius: UI_RADIUS_ROLES.control, fontSize: "12.5px", minHeight: 32 };

export function BulkOverflowMenu({
  canUpdateKeyword,
  loadingLabel,
  moreLabel,
  onOpenSchedule,
  onToggleTarget,
  readOnly,
  researchDisabledHint,
  researchHref,
  researchLabel,
  scheduleLabel,
  scheduleLoading,
  targetLabel,
}: Readonly<BulkOverflowMenuProps>) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const menuId = useId();
  const open = Boolean(anchor);

  return (
    <>
      <Tooltip content={moreLabel} semantics="description">
        <Button
          aria-controls={open ? menuId : undefined}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={moreLabel}
          className="px-2"
          disabled={scheduleLoading}
          loading={scheduleLoading}
          loadingLabel={loadingLabel}
          onClick={(event) => setAnchor((current) => (current ? null : event.currentTarget))}
          size="xs"
          variant="secondary"
        >
          <DotsThree aria-hidden weight="regular" size={16} />
        </Button>
      </Tooltip>
      <Menu
        align="end"
        anchorEl={anchor}
        contentProps={{ style: { ...menuSelectPaperStyle, minWidth: 210 } }}
        id={menuId}
        listProps={{ "aria-label": moreLabel, style: { padding: 0 } }}
        onClose={() => setAnchor(null)}
        open={open}
        side="top"
        sideOffset={6}
      >
        {canUpdateKeyword ? (
          <MenuItem
            disabled={readOnly}
            onClick={() => {
              if (readOnly) return;
              setAnchor(null);
              onToggleTarget();
            }}
            style={itemStyle}
          >
            <LinkSimple aria-hidden size={15} weight="regular" />
            <span>{targetLabel}</span>
          </MenuItem>
        ) : null}
        {canUpdateKeyword ? (
          <MenuItem
            disabled={readOnly || scheduleLoading}
            onClick={() => {
              if (readOnly || scheduleLoading) return;
              setAnchor(null);
              onOpenSchedule();
            }}
            style={itemStyle}
          >
            <CalendarDots aria-hidden size={15} weight="regular" />
            <span>{scheduleLabel}</span>
          </MenuItem>
        ) : null}
        {researchHref ? (
          <MenuItem
            component={Link}
            href={researchHref}
            onClick={() => setAnchor(null)}
            style={itemStyle}
          >
            <MagnifyingGlass aria-hidden size={15} weight="regular" />
            <span>{researchLabel}</span>
          </MenuItem>
        ) : (
          <Tooltip content={researchDisabledHint} semantics="description">
            <MenuItem
              aria-disabled="true"
              disabled
              onClick={(event) => event.preventDefault()}
              style={itemStyle}
            >
              <MagnifyingGlass aria-hidden size={15} weight="regular" />
              <span>{researchLabel}</span>
            </MenuItem>
          </Tooltip>
        )}
      </Menu>
    </>
  );
}
