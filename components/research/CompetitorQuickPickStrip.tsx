"use client";

import { normalizeDomain } from "@/lib/domains/normalize";
import { cn } from "@/lib/ui/cn";
import { GlobeIcon as Globe } from "@phosphor-icons/react/dist/csr/Globe";
import { useTranslations } from "next-intl";
import { useState } from "react";

type CompetitorQuickPickStripProps = {
  activeTarget?: string | null;
  competitorDomains: readonly string[];
  disabled?: boolean;
  onSelectDomain: (domain: string) => void;
  projectDomain?: string | null;
};

const INITIAL_COMPETITOR_CHIP_LIMIT = 6;

export function CompetitorQuickPickStrip({
  activeTarget,
  competitorDomains,
  disabled = false,
  onSelectDomain,
  projectDomain,
}: Readonly<CompetitorQuickPickStripProps>) {
  const t = useTranslations("shared.domainContext");
  const [expanded, setExpanded] = useState(false);

  const normalizedOwn = projectDomain ? normalizeDomain(projectDomain) : null;
  const normalizedActive = activeTarget ? normalizeDomain(activeTarget) : null;

  const uniqueCompetitors: string[] = [];
  const seen = new Set<string>(normalizedOwn ? [normalizedOwn] : []);
  for (const raw of competitorDomains) {
    const host = normalizeDomain(raw);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    uniqueCompetitors.push(host);
  }

  if (!normalizedOwn && uniqueCompetitors.length === 0) return null;

  const hiddenCount = Math.max(0, uniqueCompetitors.length - INITIAL_COMPETITOR_CHIP_LIMIT);
  const shownCompetitors = expanded
    ? uniqueCompetitors
    : uniqueCompetitors.slice(0, INITIAL_COMPETITOR_CHIP_LIMIT);

  return (
    <fieldset
      aria-label={t("quickPickAria")}
      className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0"
    >
      <span className="mr-0.5 text-[11.5px] font-medium text-fg-muted">{t("quickPickLabel")}</span>
      {normalizedOwn ? (
        <button
          aria-pressed={normalizedActive === normalizedOwn}
          className={cn(
            "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
            normalizedActive === normalizedOwn
              ? "border-accent-solid bg-accent-soft text-accent-text"
              : "border-border-control bg-bg-elev text-fg hover:bg-bg-subtle",
          )}
          disabled={disabled}
          onClick={() => {
            if (disabled || normalizedActive === normalizedOwn) return;
            onSelectDomain(normalizedOwn);
          }}
          type="button"
        >
          <Globe aria-hidden size={12} weight="regular" />
          <span>{t("yourSite")}</span>
          <span className="text-[11px] text-fg-muted">{normalizedOwn}</span>
        </button>
      ) : null}
      {shownCompetitors.map((domain) => {
        const isActive = normalizedActive === domain;
        return (
          <button
            aria-pressed={isActive}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              isActive
                ? "border-accent-solid bg-accent-soft font-medium text-accent-text"
                : "border-border-control bg-bg-elev text-fg-muted hover:bg-bg-subtle hover:text-fg",
            )}
            disabled={disabled}
            key={domain}
            onClick={() => {
              if (disabled || isActive) return;
              onSelectDomain(domain);
            }}
            type="button"
          >
            {domain}
          </button>
        );
      })}
      {hiddenCount > 0 ? (
        <button
          aria-expanded={expanded}
          className="inline-flex h-7 cursor-pointer items-center rounded-full border border-border-control bg-transparent px-2 text-[11.5px] font-medium text-fg-muted hover:bg-bg-subtle hover:text-fg"
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          {expanded ? t("lessCompetitors") : t("moreCompetitors", { count: hiddenCount })}
        </button>
      ) : null}
    </fieldset>
  );
}
