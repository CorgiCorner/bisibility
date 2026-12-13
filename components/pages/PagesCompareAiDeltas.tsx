"use client";

import { StatTile } from "@/components/ui/StatTile";
import type { CompareAiDelta, CompareResult } from "@/lib/pages/compare-model";
import { useFormatter, useTranslations } from "next-intl";

export function PagesCompareAiDeltas({
  data,
}: Readonly<{ data: Exclude<CompareResult["aiSearch"], undefined> }>) {
  const t = useTranslations("shared.aiSearch");
  const compare = useTranslations("projectPages.compare");
  const format = useFormatter();
  const signed = (value: number) => format.number(value, { signDisplay: "exceptZero" });
  const group = (delta: CompareAiDelta | null, label: string) => (
    <div className="min-w-0">
      <h4 className="m-0 mb-1 text-ui-caption font-semibold">{label}</h4>
      <div className="grid gap-2 lg:grid-cols-3">
        <StatTile
          density="compact"
          label={t("clicks")}
          value={delta ? signed(delta.clicks) : t("noData")}
        />
        <StatTile
          density="compact"
          label={t("impressions")}
          value={delta ? signed(delta.impressions) : t("noData")}
        />
        <StatTile
          density="compact"
          label={t("ctr")}
          value={
            delta?.ctrPoints == null
              ? t("noData")
              : t("points", {
                  value: format.number(delta.ctrPoints, {
                    maximumFractionDigits: 2,
                    signDisplay: "exceptZero",
                  }),
                })
          }
        />
      </div>
    </div>
  );

  return (
    <section className="grid gap-2 border-t border-border pt-3">
      <h3 className="m-0 text-ui-section">{t("compareTitle")}</h3>
      {data ? (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {group(data.changed, compare("seriesChanged"))}
          {group(data.unchanged, compare("seriesUnchanged"))}
        </div>
      ) : (
        <p className="m-0 text-ui-caption text-fg-muted">{t("compareUnavailable")}</p>
      )}
    </section>
  );
}
