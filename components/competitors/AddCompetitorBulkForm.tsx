"use client";

import { addManagedCompetitorSchema, normalizeCompetitorDomain } from "@/lib/competitors/types";
import { useTranslations } from "next-intl";

export function parseBulkCompetitorDomains(bulkText: string, projectDomain?: string) {
  const tokens = bulkText
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const ownDomain = projectDomain ? normalizeCompetitorDomain(projectDomain) : null;
  const valid: string[] = [];
  const seen = new Set<string>();
  let invalidOrDup = 0;
  for (const token of tokens) {
    const normalized = normalizeCompetitorDomain(token);
    if (
      !normalized ||
      !addManagedCompetitorSchema.shape.domain.safeParse(normalized).success ||
      (ownDomain && normalized === ownDomain) ||
      seen.has(normalized)
    ) {
      invalidOrDup += 1;
      continue;
    }
    seen.add(normalized);
    valid.push(normalized);
  }
  return { invalidOrDup, valid };
}

type AddCompetitorBulkFormProps = {
  bulkText: string;
  busy: boolean;
  fieldClass: string;
  invalidOrDupCount: number;
  labelClass: string;
  onChange: (value: string) => void;
  validCount: number;
};

export function AddCompetitorBulkForm({
  bulkText,
  busy,
  fieldClass,
  invalidOrDupCount,
  labelClass,
  onChange,
  validCount,
}: Readonly<AddCompetitorBulkFormProps>) {
  const drawerT = useTranslations("projectCompetitors.ui.addDrawer");

  return (
    <div className="flex flex-col gap-2">
      <label className={labelClass}>
        {drawerT("bulkLabel")}
        <textarea
          className={`${fieldClass} min-h-[120px] resize-y font-mono text-[13px]`}
          disabled={busy}
          onChange={(event) => onChange(event.target.value)}
          placeholder={drawerT("bulkPlaceholder")}
          value={bulkText}
        />
      </label>
      <span className="text-[11px] text-fg-muted">{drawerT("bulkHint")}</span>
      {bulkText.trim() ? (
        <span className="font-sans text-[11px] font-medium text-fg tabular-nums">
          {drawerT("bulkPreview", {
            duplicates: invalidOrDupCount,
            valid: validCount,
          })}
        </span>
      ) : null}
    </div>
  );
}
