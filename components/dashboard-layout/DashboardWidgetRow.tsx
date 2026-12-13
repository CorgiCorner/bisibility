"use client";

import { Button } from "@/components/ui/Button";
import { ButtonGroup } from "@/components/ui/ButtonGroup";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { Switch } from "@/components/ui/Switch";
import type { DashboardTranslator, ResolvedWidget, WidgetSpan } from "@/lib/dashboard-layout/types";
import { cn } from "@/lib/ui/cn";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import type { ButtonHTMLAttributes, Ref } from "react";
import { useId } from "react";
import { DashboardViewHelp } from "./DashboardViewHelp";

type Props = {
  widget: ResolvedWidget;
  index: number;
  count: number;
  saving: boolean;
  dragging: boolean;
  dropEdge: "before" | "after" | null;
  hintId: string;
  translate: DashboardTranslator;
  handleProps: ButtonHTMLAttributes<HTMLButtonElement>;
  controlRef: (control: "handle" | "up" | "down") => Ref<HTMLButtonElement>;
  onMove: (target: number, control: "handle" | "up" | "down") => void;
  onVisible: (visible: boolean) => void;
  onSpan: (span: WidgetSpan) => void;
};

export function DashboardWidgetRow({
  widget: { selection, definition, reason },
  index,
  count,
  saving,
  dragging,
  dropEdge,
  hintId,
  translate: t,
  handleProps,
  controlRef,
  onMove,
  onVisible,
  onSpan,
}: Props) {
  const id = useId();
  const title = t(definition.labelKey);
  const widthLabel = t("span", { title });
  const fixedSpan = definition.spans.length === 1 ? definition.spans[0] : undefined;
  return (
    <li
      data-widget-id={selection.id}
      data-reason={reason ?? undefined}
      className={cn(
        "relative flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-card border px-2.5 py-2 transition-colors sm:flex-nowrap",
        selection.visible
          ? "border-border bg-bg-elev hover:border-border-control-hover"
          : "border-border/70 bg-bg-inset/60 opacity-75 hover:opacity-100",
        dragging && "border-accent bg-accent-soft opacity-100 shadow-sm",
        dropEdge === "before" &&
          "before:absolute before:inset-x-1 before:-top-1 before:h-0.5 before:rounded-full before:bg-accent-solid",
        dropEdge === "after" &&
          "after:absolute after:inset-x-1 after:-bottom-1 after:h-0.5 after:rounded-full after:bg-accent-solid",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="w-[34px] min-w-0 shrink-0 cursor-grab text-fg-muted hover:text-fg active:cursor-grabbing"
          {...handleProps}
          disabled={saving}
          aria-label={t("reorder", { title })}
          aria-describedby={hintId}
          ref={controlRef("handle")}
          onKeyDown={(event) => {
            const target =
              event.key === "ArrowUp"
                ? index - 1
                : event.key === "ArrowDown"
                  ? index + 1
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? count - 1
                      : null;
            if (target === null) return;
            event.preventDefault();
            if (target >= 0 && target < count) onMove(target, "handle");
          }}
        >
          <DotsSixVerticalIcon weight="regular" aria-hidden size={16} />
        </Button>
        <span
          aria-hidden
          className="hidden h-5 w-5 shrink-0 items-center justify-center rounded-full bg-bg-inset text-[11px] font-medium tabular-nums text-fg-muted sm:inline-flex"
        >
          {index + 1}
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <h3
            id={`${id}-title`}
            className={cn(
              "m-0 min-w-0 break-words text-sm font-medium leading-5",
              selection.visible ? "text-fg" : "text-fg-muted",
            )}
          >
            {title}
          </h3>
          <DashboardViewHelp
            warning={Boolean(reason)}
            label={t("widgetHelp", { title })}
            description={
              reason
                ? `${t(definition.descriptionKey)} ${t(`reasons.${reason}`)}`
                : t(definition.descriptionKey)
            }
          />
        </div>
      </div>
      <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
        <MenuSelect
          ariaLabel={fixedSpan ? `${widthLabel} (${t(`spans.${fixedSpan}`)})` : widthLabel}
          disabled={saving || Boolean(fixedSpan)}
          value={fixedSpan ?? selection.span}
          triggerClassName="w-[6.5rem] min-w-0"
          options={definition.spans.map((span) => ({ value: span, label: t(`spans.${span}`) }))}
          onChange={(span) => {
            if (span === "standard" || span === "wide") onSpan(span);
          }}
        />
        <ButtonGroup variant="secondary" className="shrink-0">
          {(["up", "down"] as const).map((direction) => (
            <Button
              key={direction}
              variant="outline"
              size="sm"
              className="min-w-0"
              disabled={saving || (direction === "up" ? index === 0 : index === count - 1)}
              aria-label={t(direction === "up" ? "moveUp" : "moveDown", { title })}
              ref={controlRef(direction)}
              onClick={() => onMove(index + (direction === "up" ? -1 : 1), direction)}
            >
              {direction === "up" ? (
                <CaretUpIcon weight="regular" aria-hidden size={14} />
              ) : (
                <CaretDownIcon weight="regular" aria-hidden size={14} />
              )}
            </Button>
          ))}
        </ButtonGroup>
        <Switch
          className="shrink-0 border-0 bg-transparent"
          checked={selection.visible}
          disabled={saving}
          aria-labelledby={`${id}-title`}
          onChange={(event) => onVisible(event.currentTarget.checked)}
        />
      </div>
    </li>
  );
}
