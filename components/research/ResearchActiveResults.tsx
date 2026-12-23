"use client";

import { ActionPaymentModal } from "@/components/action-payment/ActionPaymentModal";
import { useSessionSpend } from "@/components/cost-estimate/SessionSpendProvider";
import type { FindKeywordWeakSpotsAction } from "@/lib/actions/keyword-weak-spots";
import { useTranslations } from "next-intl";
import { type ComponentProps, useMemo } from "react";
import { ResearchResults } from "./ResearchResults";
import { researchScopeMetricsAvailable } from "./research-scope-capability";
import {
  type ResearchTab,
  type ResearchWorkspaceProps,
  researchScopeLocationKey,
  researchScopeTrackingLocation,
} from "./research-workspace-model";
import { mergeWeakSpotRows, useKeywordWeakSpots } from "./useKeywordWeakSpots";

/** Weak spots run on DataForSEO only, whichever provider the research itself used. */
function weakSpotConnectionId(
  connections: ResearchWorkspaceProps["context"]["connections"],
  selectedId: string,
) {
  const eligible = connections.filter((connection) => connection.provider === "dataforseo");
  return (eligible.find((connection) => connection.id === selectedId) ?? eligible[0])?.id;
}

/** Stays mounted while tabs change, so checked keywords keep their weak spots. */
export function ResearchActiveResults({
  activeTab,
  assessPaymentsAction,
  connectionId,
  context,
  findWeakSpotsAction,
  researching,
  ...results
}: Readonly<
  {
    activeTab: ResearchTab | null;
    connectionId: string;
    findWeakSpotsAction?: FindKeywordWeakSpotsAction;
    researching: boolean;
  } & Pick<ResearchWorkspaceProps, "assessPaymentsAction" | "context"> &
    Pick<
      ComponentProps<typeof ResearchResults>,
      "costContext" | "onAdd" | "onDeeper" | "onRemoveSaved" | "onSave" | "trackingMarketCount"
    >
>) {
  const { addSpend } = useSessionSpend();
  const t = useTranslations("projectResearch.weakSpots");
  const weakSpots = useKeywordWeakSpots({
    action: findWeakSpotsAction,
    addSpend,
    assessPaymentsAction,
    projectId: context.project.id,
  });
  const locationKey = activeTab ? researchScopeLocationKey(activeTab.scope) : "";
  const outcome = activeTab?.outcome.ok ? activeTab.outcome : null;
  const result = useMemo(
    () =>
      outcome && {
        ...outcome,
        rows: mergeWeakSpotRows(outcome.rows, weakSpots.results, locationKey),
      },
    [outcome, locationKey, weakSpots.results],
  );

  return (
    <>
      <ActionPaymentModal confirmLabel={t("confirm")} fixedReuseWindow review={weakSpots.review} />
      {!researching && activeTab && result && result.rows.length > 0 ? (
        <ResearchResults
          {...results}
          defaultTracking={{
            device: context.defaultDevice,
            location: researchScopeTrackingLocation(activeTab.scope),
            scheduleFrequency: "project_default",
          }}
          deeperEstimate={activeTab.deeperEstimate}
          key={activeTab.id}
          metricsAvailable={researchScopeMetricsAvailable(activeTab.scope)}
          projectId={context.project.id}
          requestedLimit={activeTab.requestedLimit}
          result={result}
          seed={activeTab.seed}
          weakSpots={
            findWeakSpotsAction
              ? {
                  busy: weakSpots.busy,
                  check: (keywords, options) =>
                    void weakSpots.check({
                      connectionId: weakSpotConnectionId(context.connections, connectionId),
                      fresh: options?.fresh,
                      keywords,
                      locationKey,
                    }),
                  dismissNotice: weakSpots.dismissNotice,
                  notice: weakSpots.noticeFor(locationKey),
                  running: weakSpots.runningFor(locationKey),
                }
              : undefined
          }
        />
      ) : null}
    </>
  );
}
