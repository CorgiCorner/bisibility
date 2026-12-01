"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

export function ResearchResultsToolbar({
  children,
  history,
}: Readonly<{ children?: ReactNode; history: ReactNode }>) {
  const t = useTranslations("researchHistory");
  return (
    <div
      className="flex min-w-0 flex-wrap items-center justify-between gap-2"
      data-research-results-toolbar=""
    >
      <div className="min-w-0 max-w-full overflow-x-auto">
        {children ?? <h2 className="m-0 text-ui-body font-semibold">{t("results")}</h2>}
      </div>
      <div className="ml-auto shrink-0">{history}</div>
    </div>
  );
}
