"use client";

import {
  loadReportHistoryAction,
  readStoredResearchReportAction,
} from "@/lib/actions/research-history";
import { PROVIDER_CATALOG } from "@/lib/providers/catalog-metadata";
import type { ReportHistorySurface } from "@/lib/research-history/contract";
import { useLocale, useTranslations } from "next-intl";
import { ResearchHistoryButton } from "./ResearchHistoryButton";
import { ResearchResultsToolbar } from "./ResearchResultsToolbar";

export type StoredReportSelection = Extract<
  Awaited<ReturnType<typeof readStoredResearchReportAction>>,
  { ok: true }
>;

export function StoredReportHistory({
  onOpen,
  projectRef,
  surface,
}: Readonly<{
  onOpen: (selection: StoredReportSelection) => void;
  projectRef: string;
  surface: ReportHistorySurface;
}>) {
  const t = useTranslations();
  const locale = useLocale();
  const region = new Intl.DisplayNames(locale, { type: "region" });
  const language = new Intl.DisplayNames(locale, { type: "language" });
  return (
    <ResearchResultsToolbar
      history={
        <ResearchHistoryButton
          adapter={{
            chipLabel: (chip) => chip.value,
            loadPage: async (query) => {
              const result = await loadReportHistoryAction({ ...query, projectRef, surface });
              if (!result.ok) throw new Error("History unavailable");
              return result.page;
            },
            noun: "reports",
            onOpen: async (row) => {
              const result = await readStoredResearchReportAction({
                projectRef,
                snapshotId: row.key,
                surface,
              });
              if (!result.ok) return false;
              onOpen(result);
              return true;
            },
            renderMeta: ({ meta }) => {
              if (meta.kind !== "report") return null;
              const provider = PROVIDER_CATALOG.find((item) => item.id === meta.provider)?.label;
              const market = meta.countryCode && region.of(meta.countryCode);
              const languageLabel = meta.languageCode && language.of(meta.languageCode);
              const scope =
                surface === "backlinks"
                  ? meta.scope === "page"
                    ? t("projectBacklinks.workspace.snapshot.exactPage")
                    : t("projectBacklinks.workspace.snapshot.wholeSite", {
                        included: String(meta.includeSubdomains),
                      })
                  : meta.scope === "subdomain"
                    ? t("projectDomainOverview.workspace.ui.subdomain")
                    : t("projectDomainOverview.workspace.ui.wholeDomain");
              return [market, languageLabel, scope, provider].filter(Boolean).join(" · ");
            },
            searchPlaceholder: t("researchHistory.searchReports"),
          }}
        />
      }
    />
  );
}
