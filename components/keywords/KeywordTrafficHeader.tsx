import { SectionChevron } from "@/components/keyword-detail-history/section-disclosure";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { cn } from "@/lib/ui/cn";
import type { ReactNode } from "react";

export function KeywordTrafficHeader({
  title,
  description,
  help,
  actions,
  open,
  toggle,
}: Readonly<{
  title: string;
  description?: ReactNode;
  help?: string;
  actions?: ReactNode;
  open: boolean;
  toggle: () => void;
}>) {
  return (
    <div
      className={cn(
        "flex justify-between gap-3",
        description ? "items-start" : "items-center",
        actions && "flex-wrap",
      )}
    >
      <div className={cn("min-w-0 flex-1", actions && "basis-60")}>
        <div className="flex items-center gap-2">
          <SectionTitle>{title}</SectionTitle>
          {help ? <InfoTooltip size="label" text={help} /> : null}
        </div>
        {description ? (
          <p className="m-0 mt-1 text-[12px] leading-5 text-fg-muted">{description}</p>
        ) : null}
      </div>
      <div className="flex flex-none items-center gap-2">
        {actions}
        <SectionChevron open={open} toggle={toggle} title={title} />
      </div>
    </div>
  );
}
