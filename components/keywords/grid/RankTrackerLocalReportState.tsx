"use client";

import { LocalReportCard } from "@/components/local-reports/LocalReportCard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import type { RankTrackerLocalPresentation } from "@/lib/queries/rank-tracker-local-model";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { useTranslations } from "next-intl";

export function RankTrackerLocalReportState({
  local,
  localSetupHref,
}: Readonly<{ local?: RankTrackerLocalPresentation; localSetupHref?: string }>) {
  const t = useTranslations("projectRankTracker.reportScope");
  const localState = local?.context.state ?? "missing";
  const noChoices = !local?.context.choices.length;
  const needsBusiness = localState === "missing" && noChoices;
  return (
    <>
      {localState !== "ready" ? (
        <EmptyState
          title={t(
            needsBusiness
              ? "setupTitle"
              : localState === "missing"
                ? "chooseSubject"
                : "unavailableTitle",
          )}
          description={
            <span role="status">
              {t(needsBusiness ? "setupDescription" : `state.${localState}`)}
            </span>
          }
          icon={<MapPinIcon aria-hidden size={24} weight="regular" />}
          action={
            localSetupHref && noChoices ? (
              <Button href={localSetupHref} size="sm" variant="secondary">
                {t("setupBusiness")}
              </Button>
            ) : null
          }
        />
      ) : local?.unsupportedFilters ? (
        <p role="status">{t("unsupportedFilters")}</p>
      ) : null}
      {local?.summary ? (
        <LocalReportCard namespace="projectRankTracker.localSummary" report={local.summary} />
      ) : null}
    </>
  );
}
