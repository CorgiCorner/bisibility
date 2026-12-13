"use client";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/ui/cn";
import type { ReactNode } from "react";

export function HistoryFilterChip({
  label,
  onClick,
  selected,
}: Readonly<{ label: ReactNode; onClick: () => void; selected: boolean }>) {
  return (
    <Button
      aria-pressed={selected}
      className={cn(
        "rounded-full border border-border-control text-ui-caption hover:border-border-control-hover focus-visible:border-accent",
        selected
          ? "bg-accent-soft text-accent-text"
          : "bg-bg-elev text-fg-muted hover:text-accent-text focus-visible:text-accent-text",
      )}
      onClick={onClick}
      size="input"
      type="button"
      variant="ghost"
    >
      {label}
    </Button>
  );
}
