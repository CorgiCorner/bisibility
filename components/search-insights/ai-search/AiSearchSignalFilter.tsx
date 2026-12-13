"use client";

import { Pill } from "@/components/ui/Pill";
import type { AiSearchSignal } from "@/lib/search-insights/queries/ai-search-model";
import { useFormatter, useTranslations } from "next-intl";

type Translate = ReturnType<typeof useTranslations<"projectSearchInsights.aiSearch">>;

export function signalLabel(t: Translate, signal: AiSearchSignal) {
  switch (signal) {
    case "dropping":
      return t("signalDropping");
    case "low_ctr":
      return t("signalLowCtr");
    case "rising":
      return t("signalRising");
  }
}

export function AiSearchSignalFilter({
  counts,
  onChange,
  signals,
  total,
  value,
}: {
  counts: Record<AiSearchSignal, number>;
  onChange: (value: AiSearchSignal | "all") => void;
  signals: readonly AiSearchSignal[];
  total: number;
  value: AiSearchSignal | "all";
}) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  return (
    <fieldset aria-label={t("signalFilterLabel")} className="m-0 flex flex-wrap gap-2 border-0 p-0">
      <Pill
        active={value === "all"}
        aria-pressed={value === "all"}
        onClick={() => onChange("all")}
        size="md"
      >
        {t("signalCount", { count: format.number(total), label: t("signalAll") })}
      </Pill>
      {signals.map((signal) => (
        <Pill
          active={value === signal}
          aria-pressed={value === signal}
          disabled={counts[signal] === 0 && value !== signal}
          key={signal}
          onClick={() => onChange(signal)}
          size="md"
        >
          {t("signalCount", {
            count: format.number(counts[signal]),
            label: signalLabel(t, signal),
          })}
        </Pill>
      ))}
    </fieldset>
  );
}
