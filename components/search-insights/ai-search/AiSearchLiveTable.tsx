"use client";

import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type {
  AiSearchLiveBreakdown,
  AiSearchLiveDimension,
} from "@/lib/search-insights/queries/ai-search-live";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { aiSearchMetricColumns } from "./AiSearchTable";
import { countryLabel } from "./country-label";

type Translate = ReturnType<typeof useTranslations<"projectSearchInsights.aiSearch">>;
export type AiSearchLiveState =
  | AiSearchLiveBreakdown
  | { status: "failed" }
  | { status: "loading" };

function deviceLabel(t: Translate, key: string) {
  switch (key.toUpperCase()) {
    case "DESKTOP":
      return t("deviceDesktop");
    case "MOBILE":
      return t("deviceMobile");
    case "TABLET":
      return t("deviceTablet");
    default:
      return key;
  }
}

function statusMessage(
  t: Translate,
  status: Exclude<AiSearchLiveState["status"], "loading" | "ready">,
) {
  switch (status) {
    case "activation_required":
      return t("liveActivationRequired");
    case "failed":
      return t("liveFailed");
    case "needs_reauth":
      return t("liveNeedsReauth");
    case "rate_limited":
      return t("liveRateLimited");
    case "unavailable":
      return t("liveUnavailable");
  }
}

export function AiSearchLiveTable({
  dimension,
  onRetry,
  state,
}: Readonly<{
  dimension: AiSearchLiveDimension;
  onRetry: () => void;
  state: AiSearchLiveState;
}>) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  const locale = useLocale();
  if (state.status === "loading") {
    return (
      <>
        <span className="sr-only" role="status">
          {t("liveLoading")}
        </span>
        <p aria-busy="true" className="m-0 px-1 py-6 text-ui-body text-fg-muted">
          <span aria-hidden="true">{t("liveLoading")}</span>
        </p>
      </>
    );
  }
  if (state.status !== "ready") {
    return (
      <div className="flex flex-col items-start gap-2 px-1 py-6">
        <p className="m-0 text-ui-body text-fg-muted">{statusMessage(t, state.status)}</p>
        {state.status === "failed" || state.status === "rate_limited" ? (
          <Button onClick={onRetry} size="sm" variant="secondary">
            {t("liveRetry")}
          </Button>
        ) : null}
      </div>
    );
  }
  if (!state.rows.length) {
    return <p className="m-0 px-1 py-6 text-ui-body text-fg-muted">{t("liveEmpty")}</p>;
  }
  const rows = state.rows.map((row) => ({ ...row, id: row.key }));
  const names = new Intl.DisplayNames(locale, { fallback: "none", type: "region" });
  const country = dimension === "country";
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <DataTable
        ariaLabel={t(country ? "tabCountries" : "tabDevices")}
        columns={[
          {
            cell: ({ row }) =>
              country ? countryLabel(names, row.original.key) : deviceLabel(t, row.original.key),
            header: t(country ? "colCountry" : "colDevice"),
            id: "key",
            meta: { flex: 1 },
            minSize: 145,
            size: 175,
          },
          ...aiSearchMetricColumns<(typeof rows)[number]>(t, format),
        ]}
        density="compact"
        id={`ai-search-${dimension}`}
        onSortingChange={() => undefined}
        rows={rows}
        sorting={null}
      />
      <p className="m-0 text-ui-caption text-fg-muted">{t("liveNote")}</p>
    </div>
  );
}
