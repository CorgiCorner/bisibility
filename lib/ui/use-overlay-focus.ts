"use client";
import { useInsertionEffect, useRef } from "react";

// Captures the opener before anything in the dialog takes focus. The portal mounts its content in the
// same commit that opens it, and React focuses `autoFocus` controls during the layout phase of that
// commit, so a layout effect here would already see the control inside the dialog.
export function useOverlayFocus(open: boolean) {
  const previous = useRef<HTMLElement | null>(null);
  useInsertionEffect(() => {
    if (open && document.activeElement instanceof HTMLElement)
      previous.current = document.activeElement;
  }, [open]);
  return previous;
}
