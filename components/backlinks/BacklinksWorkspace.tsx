"use client";
import { ActionPaymentModal } from "@/components/action-payment/ActionPaymentModal";
import { ActionPaymentPrice } from "@/components/action-payment/ActionPaymentPrice";
import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import { useSessionSpend } from "@/components/cost-estimate/SessionSpendProvider";
import { StoredBacklinksView } from "@/components/demo-research/StoredBacklinksView";
import { CompetitorQuickPickStrip } from "@/components/research/CompetitorQuickPickStrip";
import {
  StoredReportHistory,
  type StoredReportSelection,
} from "@/components/research-history/StoredReportHistory";
import { ProviderAccessEmptyState } from "@/components/ui/ProviderAccessEmptyState";
import { ProviderAccessGate } from "@/components/ui/ProviderAccessGate";
import type { ActionPaymentOption } from "@/lib/action-payment/contract";
import type { AnalyzeBacklinksActionInput } from "@/lib/actions/backlinks";
import type { BacklinkTargetScope } from "@/lib/providers/types";
import { appPath } from "@/lib/routing/app-path";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AnalyzeCard } from "./AnalyzeCard";
import { BacklinksRunNotice } from "./BacklinksFailedSummary";
import { BacklinksIdleState } from "./BacklinksIdleState";
import { BacklinksResultsLoading } from "./BacklinksLoadingSkeletons";
import { BacklinksResults } from "./BacklinksResults";
import {
  backlinksAppendInput,
  backlinksRefreshInput,
  workspaceBacklinksActionHandlers,
} from "./backlinks-append-state";
import type { BacklinksView } from "./backlinks-table-model";
import {
  activeBacklinksQuickPickTarget,
  type BacklinksLimit,
  type BacklinksWorkspaceProps,
  buildBacklinksRequestInput,
  initialBacklinksLimit,
  isSameSiteQuickPick,
  type RecentBacklinksTarget,
  recentTargetAnalysisRequest,
  recentTargetOverrides,
  removeRecentBacklinksTarget,
  upsertRecentBacklinksTarget,
} from "./backlinks-workspace-model";
import { RecentTargets } from "./RecentTargets";
import { useBacklinksEstimate } from "./useBacklinksEstimate";
import { useBacklinksRun } from "./useBacklinksRun";

export function BacklinksWorkspace({
  addCompetitorAction,
  analyzeAction,
  context,
  initialEstimate,
  initialScope = "site",
  initialSnapshot = null,
  initialTarget = "",
  initialView = "backlinks",
  loadMoreAction,
  loadReferringDomainsAction,
  projectId,
}: Readonly<BacklinksWorkspaceProps>) {
  const t = useTranslations("projectBacklinks.workspace");
  const { addSpend } = useSessionSpend();
  const [target, setTarget] = useState(initialTarget);
  const [storedReport, setStoredReport] = useState<StoredReportSelection | null>(null);
  const [scope, setScope] = useState<BacklinkTargetScope>(initialScope);
  const [activeView, setActiveView] = useState<BacklinksView>(initialView);
  const [resultLimit, setResultLimit] = useState<BacklinksLimit>(
    initialBacklinksLimit(initialSnapshot),
  );
  const [includeSubdomains, setIncludeSubdomains] = useState(
    initialSnapshot ? initialSnapshot.includeSubdomains : initialScope === "site",
  );
  const [provider, setProvider] = useState(
    initialSnapshot && initialSnapshot.provider !== "unknown"
      ? initialSnapshot.provider
      : context.providers?.[0]?.value,
  );
  const [recentTargets, setRecentTargets] = useState(context.recentTargets);
  const [paymentOption, setPaymentOption] = useState<ActionPaymentOption>();
  const paymentReview = useActionPaymentReview();
  const providerReady = context.providerStatus === "connected";

  const requestInput = (
    nextTarget: string,
    overrides: Partial<AnalyzeBacklinksActionInput> = {},
  ): AnalyzeBacklinksActionInput =>
    buildBacklinksRequestInput(
      { includeSubdomains, paymentOption, projectId, provider, resultLimit, scope },
      nextTarget,
      overrides,
    );
  const { estimate, scheduleEstimate } = useBacklinksEstimate(
    analyzeAction,
    requestInput,
    initialEstimate,
  );

  const run = useBacklinksRun({
    analyzeAction,
    initialSnapshot,
    requestInput,
    scope,
    target,
    resultLimit,
    paymentReview,
    addSpend,
    rememberTarget,
  });
  const readOnly =
    !providerReady ||
    run.snapshotUnresolved ||
    Boolean(run.failedSummary) ||
    run.snapshot?.provider === "unknown";

  function resetAndEstimate(
    nextTarget: string,
    overrides: Partial<AnalyzeBacklinksActionInput> = {},
  ) {
    run.clearResult();
    scheduleEstimate(nextTarget, overrides);
  }
  function applyTarget(nextTarget: string, overrides: Partial<AnalyzeBacklinksActionInput> = {}) {
    run.clearReport();
    setTarget(nextTarget);
    scheduleEstimate(nextTarget, overrides);
  }
  function selectQuickPick(domain: string) {
    if (run.submitting || isSameSiteQuickPick(target, scope, domain)) return;
    setStoredReport(null);
    if (scope !== "site") setScope("site");
    applyTarget(domain, { targetScope: "site" });
  }
  function openRecentTarget(recent: RecentBacklinksTarget) {
    const next = recentTargetOverrides(recent, provider);
    setStoredReport(null);
    setTarget(recent.target);
    setScope(next.scope);
    setIncludeSubdomains(next.includeSubdomains);
    setResultLimit(recent.resultLimit);
    setProvider(next.provider);
    if (next.provider !== provider) run.clearResult();
    else run.clearReport();
    scheduleEstimate(recent.target, next.overrides);
    if (!next.cachedFresh) run.setCacheMissNotice(true);
    else void run.analyze(recentTargetAnalysisRequest(recent));
  }

  function rememberTarget(next: RecentBacklinksTarget) {
    setRecentTargets((current) => upsertRecentBacklinksTarget(current, next));
  }

  const displayedSnapshot =
    storedReport?.surface === "backlinks" ? storedReport.report : run.snapshot;

  return (
    <section aria-label={t("aria")} className="grid min-w-0 gap-4">
      <ProviderAccessGate
        showNotice={Boolean(run.snapshot || run.failedSummary)}
        surface="backlinks"
        blocked={
          context.providerStatus === "no_provider" || context.providerStatus === "needs_reauth"
        }
        reconnect={context.providerStatus === "needs_reauth"}
        providers={context.supportingProviders}
        href={appPath(projectId, "providers")}
      >
        <AnalyzeCard
          compact={Boolean(run.snapshot || storedReport)}
          disabled={run.draftUnresolved}
          estimate={estimate}
          loadedScope={displayedSnapshot?.targetScope}
          loadedTarget={displayedSnapshot?.target}
          onPaymentOptionChange={(option) => {
            setPaymentOption(option);
            scheduleEstimate(target, { paymentOptionId: option.id, provider: option.providerId });
          }}
          provider={provider}
          providers={context.providers}
          onProviderChange={(next) => {
            setProvider(next);
            setPaymentOption(undefined);
            resetAndEstimate(target, { provider: next });
          }}
          includeSubdomains={includeSubdomains}
          onIncludeSubdomainsChange={(value) => {
            setIncludeSubdomains(value);
            scheduleEstimate(target, { includeSubdomains: value });
          }}
          onLimitChange={(limit) => {
            setResultLimit(limit);
            scheduleEstimate(target, { resultLimit: limit });
          }}
          onScopeChange={(nextScope) => {
            setScope(nextScope);
            const nextIncludeSubdomains = nextScope === "page" ? false : includeSubdomains;
            if (nextScope === "page") setIncludeSubdomains(false);
            scheduleEstimate(target, {
              includeSubdomains: nextIncludeSubdomains,
              targetScope: nextScope,
            });
          }}
          onSubmit={() => {
            setStoredReport(null);
            void run.analyze();
          }}
          onTargetChange={(nextTarget) => {
            if (nextTarget !== target) applyTarget(nextTarget);
          }}
          resultLimit={resultLimit}
          scope={scope}
          submitting={run.submitting}
          target={target}
        />
      </ProviderAccessGate>
      <CompetitorQuickPickStrip
        activeTarget={activeBacklinksQuickPickTarget(target, scope)}
        competitorDomains={context.competitorDomains ?? []}
        disabled={run.submitting}
        onSelectDomain={selectQuickPick}
        projectDomain={context.defaultTarget}
      />
      <ActionPaymentModal review={paymentReview} />
      <StoredReportHistory onOpen={setStoredReport} projectRef={projectId} surface="backlinks" />
      {run.failurePayment && !run.failedSummary ? (
        <PaymentChargeLine payment={run.failurePayment} />
      ) : null}
      <RecentTargets
        onOpen={openRecentTarget}
        onRemove={(r) => setRecentTargets((c) => removeRecentBacklinksTarget(c, r))}
        targets={recentTargets}
      />
      <BacklinksRunNotice
        budgetReason={run.budgetReason}
        cacheMissNotice={run.cacheMissNotice}
        failed={Boolean(run.failure)}
        failedSummary={run.failedSummary}
        walletBudgetBlocked={run.walletBudgetBlocked}
      />
      {storedReport?.surface === "backlinks" ? (
        <StoredBacklinksView archive result={storedReport.report} />
      ) : run.submitting ? (
        <BacklinksResultsLoading />
      ) : run.snapshot ? (
        <div className="grid min-w-0 gap-3">
          {run.failedSummary ? (
            <p className="m-0 text-[13px] font-semibold text-fg-muted">
              {t("failedSummary.previousResult")}
            </p>
          ) : null}
          <BacklinksResults
            estimateCents={null}
            refreshPrice={
              <ActionPaymentPrice
                action={analyzeAction}
                input={backlinksRefreshInput(projectId, run.snapshot, resultLimit)}
              />
            }
            loadMorePrice={
              <ActionPaymentPrice
                action={loadMoreAction}
                input={backlinksAppendInput(projectId, run.snapshot)}
              />
            }
            loadReferringDomainsAction={loadReferringDomainsAction}
            onSpend={addSpend}
            addCompetitorAction={addCompetitorAction}
            canTrackCompetitor={context.canTrackCompetitor}
            competitorDomains={context.competitorDomains}
            projectDomain={context.defaultTarget || undefined}
            projectId={projectId}
            {...workspaceBacklinksActionHandlers({
              addSpend,
              analyze: run.analyze,
              loadMoreAction,
              paymentReview,
              projectId,
              readOnly,
              resultLimit,
              setSnapshot: run.setSnapshot,
              snapshot: run.snapshot,
            })}
            readOnly={readOnly}
            refreshing={run.submitting}
            snapshot={run.snapshot}
            tableProps={{ initialView: activeView, onViewChange: setActiveView }}
          />
        </div>
      ) : run.failedSummary ? null : context.providerStatus !== "connected" ? (
        <ProviderAccessEmptyState
          surface="backlinks"
          href={appPath(projectId, "providers")}
          providers={context.supportingProviders}
          reconnect={context.providerStatus === "needs_reauth"}
        />
      ) : (
        <BacklinksIdleState cacheTtlSeconds={context.cacheTtlSeconds} projectRef={projectId} />
      )}
    </section>
  );
}
