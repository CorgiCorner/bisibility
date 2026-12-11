"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { composeDashboardLayout } from "@/lib/dashboard-layout/compose";
import type {
  DashboardDraft,
  DashboardDraftAction,
  DashboardSaveRequest,
} from "@/lib/dashboard-layout/draft";
import {
  cancelDashboardDraft,
  dashboardDraftIsDirty,
  requestDashboardSave,
  updateDashboardDraft,
} from "@/lib/dashboard-layout/draft";
import { moveDashboardWidgetTo } from "@/lib/dashboard-layout/reorder";
import type {
  DashboardAccess,
  DashboardLayout,
  DashboardPreset,
  DashboardTranslator,
  WidgetId,
} from "@/lib/dashboard-layout/types";
import { useId, useRef } from "react";
import { DashboardViewHelp } from "./DashboardViewHelp";
import { DashboardWidgetRow } from "./DashboardWidgetRow";
import { useWidgetReorder } from "./use-widget-reorder";

export type DashboardLayoutEditorProps = {
  embedded?: boolean;
  pending?: boolean;
  defaultDisabled?: boolean;
  onSetDefault?: () => void;
  state: DashboardDraft;
  access: DashboardAccess;
  translate: DashboardTranslator;
  onChange: (state: DashboardDraft) => void;
  layoutForPreset: (preset: DashboardPreset) => DashboardLayout;
  templateForPreset: (preset: DashboardPreset) => DashboardLayout;
  /** The host owns persistence, authz, idempotency, and applying the CAS result. */
  onSave: (request: DashboardSaveRequest) => void;
  onCancel: (state: DashboardDraft) => void;
  canSavePersonalLayout: boolean;
  onClosedFocusReturn: () => void;
};

function editorStatus(state: DashboardDraft, t: DashboardTranslator): string {
  if (state.status === "conflict") return t("conflict");
  if (state.status === "error") return t("saveError");
  if (state.status === "saving") return t("saving");
  if (state.status === "saved") return t("saved");
  return state.movement
    ? t("moved", {
        title: t(`widgets.${state.movement.id}.label`),
        position: state.movement.position,
      })
    : "";
}

export function DashboardLayoutEditor({
  state,
  access,
  translate: t,
  onChange,
  layoutForPreset,
  templateForPreset,
  onSave,
  onCancel,
  canSavePersonalLayout,
  onClosedFocusReturn,
  embedded = false,
  pending = false,
  defaultDisabled = true,
  onSetDefault,
}: DashboardLayoutEditorProps) {
  const id = useId();
  const pendingFocus = useRef<{ key: string } | null>(null);
  const composition = composeDashboardLayout(state.draft, access);
  const available = composition.widgets.filter((widget) =>
    widget.definition.presets.includes(state.draft.preset),
  );
  const saving = state.status === "saving" || pending;
  const conflict = state.status === "conflict";
  const visibleCount = available.filter((widget) => widget.selection.visible).length;
  const presetSelect = (
    <MenuSelect
      ariaLabel={t("preset")}
      value={state.draft.preset}
      disabled={saving}
      options={(["general", "local", "competitors"] as const).map((preset) => ({
        value: preset,
        label: t(`presets.${preset}`),
      }))}
      onChange={(preset) => {
        reorder.cancel();
        if (preset === "general" || preset === "local" || preset === "competitors")
          change({ type: "preset", layout: layoutForPreset(preset) });
      }}
    />
  );
  function change(action: DashboardDraftAction) {
    onChange(updateDashboardDraft(state, action));
  }
  function moveTo(widget: WidgetId, target: number, control: "handle" | "up" | "down") {
    const targetIndex = state.draft.widgets.findIndex(
      (item) => item.id === available[target]?.selection.id,
    );
    if (targetIndex < 0) return;
    const next = moveDashboardWidgetTo(state, widget, targetIndex);
    if (next === state) return;
    const nextControl =
      control === "handle"
        ? control
        : target === 0
          ? "down"
          : target === available.length - 1
            ? "up"
            : control;
    pendingFocus.current = { key: `${widget}:${nextControl}` };
    onChange(next);
  }
  const reorder = useWidgetReorder({
    order: available.map((widget) => widget.selection.id),
    disabled: saving,
    onDrop: (widget, target) => moveTo(widget, target, "handle"),
  });
  function cancel() {
    if (saving || conflict) return;
    pendingFocus.current = null;
    onCancel(cancelDashboardDraft(state));
    onClosedFocusReturn();
  }

  return (
    <Card
      component="section"
      aria-labelledby={embedded ? undefined : `${id}-title`}
      className={`flex min-w-0 flex-col ${embedded ? "border-0 p-0" : ""}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing)
          return;
        event.preventDefault();
        event.stopPropagation();
        if (reorder.isDragging()) reorder.cancel();
        else cancel();
      }}
    >
      {embedded ? (
        <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-card border border-border bg-bg-inset/70 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xs font-medium text-fg-muted">{t("preset")}</span>
            {presetSelect}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {onSetDefault ? (
              <Button
                variant="outline"
                size="sm"
                className="font-normal"
                disabled={defaultDisabled || saving}
                onClick={onSetDefault}
              >
                {t("setDefault")}
              </Button>
            ) : null}
            <DashboardViewHelp label={t("viewDetails")} description={t("viewHelp")} />
          </div>
        </header>
      ) : (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <h2 id={`${id}-title`} className="m-0 text-base font-semibold leading-6">
              {t("title")}
            </h2>
            <DashboardViewHelp label={t("viewDetails")} description={t("viewHelp")} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="sr-only text-xs font-medium text-fg-muted sm:not-sr-only">
              {t("preset")}
            </span>
            {presetSelect}
          </div>
        </header>
      )}
      <div className="mt-3 mb-2 flex items-center justify-between gap-2 px-0.5">
        <p
          id={`${id}-reorder-hint`}
          className="sr-only m-0 text-xs leading-5 text-fg-muted sm:not-sr-only"
        >
          {t("reorderHint")}
        </p>
        <span
          aria-hidden
          className="ml-auto shrink-0 rounded-full border border-border bg-bg-inset px-2 py-0.5 text-[11px] font-medium tabular-nums text-fg-muted"
        >
          {visibleCount} / {available.length}
        </span>
      </div>
      <div
        ref={reorder.attachScroller}
        className="max-h-[min(28rem,50dvh)] min-h-32 overflow-y-auto overscroll-contain py-0.5"
      >
        <ol
          ref={reorder.list}
          // biome-ignore lint/a11y/noRedundantRoles: VoiceOver needs an explicit list role when native markers are removed.
          role="list"
          aria-busy={saving}
          className={`m-0 flex list-none flex-col gap-1.5 p-0 ${reorder.preview ? "select-none" : ""}`}
        >
          {available.map((widget, index) => (
            <DashboardWidgetRow
              key={widget.selection.id}
              widget={widget}
              index={index}
              count={available.length}
              saving={saving}
              dragging={reorder.preview?.id === widget.selection.id}
              dropEdge={
                reorder.preview?.over === index && reorder.preview.over !== reorder.preview.from
                  ? reorder.preview.over < reorder.preview.from
                    ? "before"
                    : "after"
                  : null
              }
              hintId={`${id}-reorder-hint`}
              translate={t}
              handleProps={reorder.handleProps(widget.selection.id, index)}
              controlRef={(control) => (node) => {
                const token = pendingFocus.current;
                if (!node || token?.key !== `${widget.selection.id}:${control}`) return;
                // Native DOM moves can blur a node after its ref callback runs.
                queueMicrotask(() => {
                  if (pendingFocus.current !== token) return;
                  pendingFocus.current = null;
                  if (node.isConnected && !node.disabled) node.focus();
                });
              }}
              onMove={(target, control) => moveTo(widget.selection.id, target, control)}
              onVisible={(visible) => change({ type: "visible", id: widget.selection.id, visible })}
              onSpan={(span) => change({ type: "span", id: widget.selection.id, span })}
            />
          ))}
        </ol>
      </div>
      <footer className="mt-3.5 flex flex-col gap-2.5 border-t border-border pt-3.5">
        <p
          role="status"
          aria-live="polite"
          className="m-0 text-xs leading-5 text-fg-muted empty:hidden"
        >
          {editorStatus(state, t)}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-fg-muted hover:text-fg"
            disabled={saving || conflict}
            onClick={() => {
              reorder.cancel();
              change({ type: "reset", layout: templateForPreset(state.draft.preset) });
            }}
          >
            {t("resetPreset")}
          </Button>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={saving || conflict} onClick={cancel}>
              {t("cancel")}
            </Button>
            <Button
              size="sm"
              disabled={
                !composition.authorized ||
                canSavePersonalLayout !== true ||
                saving ||
                conflict ||
                !dashboardDraftIsDirty(state)
              }
              onClick={() => {
                reorder.cancel();
                pendingFocus.current = null;
                const result = requestDashboardSave(state);
                if (result) {
                  onChange(result.state);
                  onSave(result.request);
                }
              }}
            >
              {t("save")}
            </Button>
          </div>
        </div>
      </footer>
    </Card>
  );
}
