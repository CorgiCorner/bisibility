"use client";

import { Divider } from "@/components/ui/Divider";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { menuSelectTriggerClass } from "@/components/ui/MenuSelect";
import { Tooltip } from "@/components/ui/Tooltip";
import type { CanonicalSavedViewResource } from "@/lib/saved-views/canonical-model";
import { BookmarkSimpleIcon } from "@phosphor-icons/react/dist/csr/BookmarkSimple";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { type Ref, useRef, useState } from "react";
import type { PersonalViewLabels } from "./personal-control-types";

export function PersonalViewMenuTrigger({
  disabled,
  label,
  modifiedLabel,
  onOpen,
  open,
  ref,
  scopeSummary,
}: Readonly<{
  disabled: boolean;
  label: string;
  modifiedLabel?: string;
  onOpen: (element: HTMLButtonElement) => void;
  open: boolean;
  ref: Ref<HTMLButtonElement>;
  scopeSummary: string;
}>) {
  const name = useRef<HTMLSpanElement>(null);
  const [showNameHint, setShowNameHint] = useState(false);
  return (
    <Tooltip
      content={label}
      disabled={!showNameHint || open}
      semantics="description"
      placement="bottom"
    >
      <button
        ref={ref}
        type="button"
        className={`${menuSelectTriggerClass} max-w-[280px] leading-[1.25]`}
        aria-label={label}
        aria-description={modifiedLabel ? `${scopeSummary}. ${modifiedLabel}` : scopeSummary}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onPointerEnter={() => {
          const text = name.current;
          setShowNameHint(Boolean(text && text.scrollWidth > text.clientWidth));
        }}
        onPointerLeave={() => setShowNameHint(false)}
        onClick={(event) => {
          setShowNameHint(false);
          onOpen(event.currentTarget);
        }}
      >
        <BookmarkSimpleIcon
          weight="regular"
          className="shrink-0 text-fg-muted"
          aria-hidden
          size={15}
        />
        <span ref={name} className="min-w-0 truncate text-fg">
          {label}
        </span>
        {modifiedLabel ? (
          <span
            aria-hidden
            className="size-1.5 shrink-0 rounded-full bg-yellow"
            title={modifiedLabel}
          />
        ) : null}
        <CaretDownIcon weight="regular" className="shrink-0 text-fg-muted" aria-hidden size={11} />
      </button>
    </Tooltip>
  );
}

type Props = {
  anchor: HTMLElement | null;
  active: CanonicalSavedViewResource | null;
  activeViewId: string | null;
  labels: PersonalViewLabels;
  modified: boolean;
  pending: boolean;
  views: readonly CanonicalSavedViewResource[];
  writable: boolean;
  onClose: () => void;
  onDelete: () => void;
  onDiscard: () => void;
  onSelect: (view: CanonicalSavedViewResource | null) => void;
  onSetDefault: () => void;
  onSaveAs?: () => void;
  savePersonalLayout?: { label: string; enabled: boolean; onSave: () => void };
  onSaveChanges: () => void;
};

export function PersonalViewMenu({
  anchor,
  active,
  activeViewId,
  labels,
  modified,
  pending,
  views,
  writable,
  onClose,
  onDelete,
  onDiscard,
  onSelect,
  onSetDefault,
  onSaveAs,
  onSaveChanges,
  savePersonalLayout,
}: Readonly<Props>) {
  return (
    <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={onClose}>
      <MenuItem selected={!activeViewId} onClick={() => onSelect(null)}>
        {labels.general}
      </MenuItem>
      {views.map((view) => (
        <MenuItem key={view.id} selected={view.id === activeViewId} onClick={() => onSelect(view)}>
          <span className="min-w-0 flex-1 truncate">{view.name}</span>
          <span className="ml-3 text-[11px] text-fg-muted">
            {view.visibility === "private" ? labels.personal : labels.project}
          </span>
        </MenuItem>
      ))}
      <Divider />
      {savePersonalLayout ? (
        <MenuItem disabled={!savePersonalLayout.enabled} onClick={savePersonalLayout.onSave}>
          {savePersonalLayout.label}
        </MenuItem>
      ) : null}
      {onSaveAs ? (
        <MenuItem disabled={pending} onClick={onSaveAs}>
          {labels.saveAs}
        </MenuItem>
      ) : null}
      {modified && active?.canEdit ? (
        <MenuItem disabled={!writable} onClick={onSaveChanges}>
          {labels.saveChanges}
        </MenuItem>
      ) : null}
      {modified ? (
        <>
          <MenuItem
            disabled={pending}
            onClick={() => {
              onClose();
              onDiscard();
            }}
          >
            {labels.discard}
          </MenuItem>
          <Divider />
        </>
      ) : null}
      <MenuItem disabled={!writable || Boolean(activeViewId && !active)} onClick={onSetDefault}>
        {labels.setDefault}
      </MenuItem>
      {active?.canDelete ? (
        <MenuItem disabled={!writable} onClick={onDelete}>
          {labels.delete}
        </MenuItem>
      ) : null}
    </Menu>
  );
}
