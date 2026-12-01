"use client";

import {
  type ButtonHTMLAttributes,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { moveVisibleDataTableColumn } from "./data-table-column-order";

const DRAG_THRESHOLD = 5;
const SCROLL_EDGE = 32;

type Drop = { id: string; after: boolean };
type Position = { x: number; y: number };
type Drag = {
  id: string;
  key: string;
  pointerId: number;
  start: number;
  position: Position;
  active: boolean;
  handle: HTMLButtonElement;
};

type ColumnReorderOptions = {
  axis?: "horizontal" | "vertical";
  order: readonly string[];
  movable: readonly string[];
  disabled: boolean;
  scrollElement: HTMLElement | null;
  onChange?: (order: readonly string[], id: string, movableIndex: number) => void;
};

export function useDataTableColumnReorder(options: ColumnReorderOptions) {
  const { axis, movable, disabled, order, onChange } = options;
  const vertical = axis === "vertical";
  const enabled = Boolean(onChange) && !disabled && movable.length > 1;
  const key = JSON.stringify([order, movable]);
  const latest = useRef({ ...options, enabled, key });
  latest.current = { ...options, enabled, key };
  const dropArea = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef<number | null>(null);
  const focusAfterMove = useRef<{ handle: HTMLButtonElement; key: string } | null>(null);
  const [preview, setPreview] = useState<{ id: string; target: Drop | null } | null>(null);

  const cancel = useCallback((updatePreview = true) => {
    const current = drag.current;
    drag.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (current?.handle.hasPointerCapture(current.pointerId))
      current.handle.releasePointerCapture(current.pointerId);
    if (updatePreview) setPreview(null);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (drag.current && drag.current.key !== key) cancel();
    const abort = () => cancel();
    const abortOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !drag.current) return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener("keydown", abortOnEscape, true);
    window.addEventListener("blur", abort);
    window.addEventListener("resize", abort);
    return () => {
      window.removeEventListener("keydown", abortOnEscape, true);
      window.removeEventListener("blur", abort);
      window.removeEventListener("resize", abort);
      cancel(false);
    };
  }, [cancel, enabled, key]);

  useLayoutEffect(() => {
    const pendingFocus = focusAfterMove.current;
    if (!pendingFocus || pendingFocus.key === key) return;
    const { handle } = pendingFocus;
    focusAfterMove.current = null;
    if (handle.isConnected && handle.ownerDocument.activeElement === handle.ownerDocument.body)
      handle.focus({ preventScroll: true });
  }, [key]);

  function findDrop(current: Drag): Drop | null {
    const area = dropArea.current;
    const { x, y } = current.position;
    const hit = area?.ownerDocument
      .elementFromPoint?.(x, y)
      ?.closest<HTMLElement>("[data-column-id]");
    const targetId = hit?.dataset.columnId;
    if (
      !area ||
      !hit ||
      !targetId ||
      targetId === current.id ||
      !area.contains(hit) ||
      !latest.current.movable.includes(targetId)
    )
      return null;
    const rect = hit.getBoundingClientRect();
    return {
      id: targetId,
      after:
        latest.current.axis === "vertical"
          ? y > rect.top + rect.height / 2
          : x > rect.left + rect.width / 2,
    };
  }

  function track(current: Drag) {
    const target = findDrop(current);
    setPreview((previous) =>
      previous?.id === current.id &&
      previous.target?.id === target?.id &&
      previous.target?.after === target?.after
        ? previous
        : { id: current.id, target },
    );
  }

  function scrollAtEdge() {
    frame.current = null;
    const current = drag.current;
    const region = latest.current.scrollElement ?? dropArea.current;
    if (!current?.active || !region) return;
    if (!latest.current.enabled || current.key !== latest.current.key) {
      cancel();
      return;
    }
    const bounds = region.getBoundingClientRect();
    const { x, y } = current.position;
    const area = dropArea.current?.getBoundingClientRect();
    const vertical = latest.current.axis === "vertical";
    if (
      !area ||
      y < Math.max(area.top, bounds.top) ||
      y > Math.min(area.bottom, bounds.bottom) ||
      x < Math.max(area.left, bounds.left) ||
      x > Math.min(area.right, bounds.right)
    )
      return;
    const [position, start, end] = vertical
      ? [y, bounds.top, bounds.bottom]
      : [x, bounds.left, bounds.right];
    const direction = position < start + SCROLL_EDGE ? -1 : position > end - SCROLL_EDGE ? 1 : 0;
    if (!direction) return;
    const offset = vertical ? "scrollTop" : "scrollLeft";
    const before = region[offset];
    region[offset] += direction * 12;
    if (region[offset] === before) return;
    track(current);
    frame.current = requestAnimationFrame(scrollAtEdge);
  }

  function move(id: string, drop: Drop, handle?: HTMLButtonElement) {
    const { order, movable, onChange } = latest.current;
    const next = moveVisibleDataTableColumn(order, movable, id, drop.id, drop.after);
    if (!next || !onChange) return;
    if (handle) focusAfterMove.current = { handle, key: latest.current.key };
    onChange(next, id, next.filter((column) => movable.includes(column)).indexOf(id));
  }

  function handleProps(id: string): ButtonHTMLAttributes<HTMLButtonElement> {
    return {
      onPointerDown(event) {
        if (!enabled || drag.current || event.button !== 0 || event.isPrimary === false) return;
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        drag.current = {
          id,
          key,
          pointerId: event.pointerId,
          start: vertical ? event.clientY : event.clientX,
          position: { x: event.clientX, y: event.clientY },
          active: false,
          handle,
        };
      },
      onPointerMove(event) {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        current.position = { x: event.clientX, y: event.clientY };
        const position = vertical ? event.clientY : event.clientX;
        current.active ||= Math.abs(position - current.start) >= DRAG_THRESHOLD;
        if (!current.active) return;
        track(current);
        if (frame.current === null) frame.current = requestAnimationFrame(scrollAtEdge);
      },
      onPointerUp(event) {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        current.position = { x: event.clientX, y: event.clientY };
        const drop = current.active && enabled && current.key === key ? findDrop(current) : null;
        cancel();
        if (drop) move(id, drop);
      },
      onPointerCancel(event) {
        if (drag.current?.pointerId === event.pointerId) cancel();
      },
      onLostPointerCapture(event) {
        if (drag.current?.pointerId === event.pointerId) cancel();
      },
      onKeyDown(event) {
        const [previous, next] = vertical ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
        if (
          drag.current ||
          !enabled ||
          !event.altKey ||
          (event.key !== previous && event.key !== next)
        )
          return;
        event.preventDefault();
        const after = event.key === next;
        const neighbor = movable[movable.indexOf(id) + (after ? 1 : -1)];
        if (neighbor) move(id, { id: neighbor, after }, event.currentTarget);
      },
    };
  }

  return { dropArea, handleProps, preview: enabled && drag.current?.key === key ? preview : null };
}
