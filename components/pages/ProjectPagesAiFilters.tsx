"use client";

import { Button } from "@/components/ui/Button";
import { type ProjectPageAiFilter, projectPageAiFilters } from "@/lib/pages/types";
import { useTranslations } from "next-intl";

export function ProjectPagesAiFilters({
  onChange,
  value,
}: Readonly<{
  onChange: (value: ProjectPageAiFilter | undefined) => void;
  value: ProjectPageAiFilter | undefined;
}>) {
  const t = useTranslations("projectPages.aiSearch");
  return (
    <fieldset
      aria-label={t("filtersLabel")}
      className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
    >
      {[undefined, ...projectPageAiFilters].map((filter) => (
        <Button
          aria-pressed={value === filter}
          key={filter ?? "all"}
          onClick={() => onChange(filter)}
          size="sm"
          type="button"
          variant={value === filter ? "secondary" : "outline"}
        >
          {t(filter ?? "all")}
        </Button>
      ))}
    </fieldset>
  );
}
