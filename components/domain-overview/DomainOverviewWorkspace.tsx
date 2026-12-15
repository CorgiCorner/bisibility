"use client";
import { ActionPaymentModal } from "@/components/action-payment/ActionPaymentModal";
import { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import { useSessionSpend } from "@/components/cost-estimate/SessionSpendProvider";
import { StoredDomainOverviewView } from "@/components/demo-research/StoredDomainOverviewView";
import { CompetitorQuickPickStrip } from "@/components/research/CompetitorQuickPickStrip";
import {
  StoredReportHistory,
  type StoredReportSelection,
} from "@/components/research-history/StoredReportHistory";
import { ProviderAccessEmptyState } from "@/components/ui/ProviderAccessEmptyState";
import { ProviderAccessGate } from "@/components/ui/ProviderAccessGate";
import type { ActionPaymentOption } from "@/lib/action-payment/contract";
import type { DomainOverviewScope } from "@/lib/domain-overview/types";
import { appPath } from "@/lib/routing/app-path";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DomainOverviewAnalyzeCard } from "./DomainOverviewAnalyzeCard";
import { DomainOverviewFailedAttempt } from "./DomainOverviewFailedAttempt";
import { DomainOverviewResultsLoading } from "./DomainOverviewLoadingSkeletons";
import { DomainOverviewRecentTargets } from "./DomainOverviewRecentTargets";
import { DomainOverviewResults } from "./DomainOverviewResults";
import { DomainOverviewStatePanel } from "./DomainOverviewStatePanel";
import { buildDomainOverviewResultActionProps } from "./domain-overview-refresh-price";
import {
  type DomainOverviewWorkspaceProps,
  domainOverviewBlockedState,
  domainOverviewScopeForTarget,
  effectiveDomainOverviewTarget,
  failureCharge,
  failureResetAt,
  filterDomainRecentTargets,
  reportFrom,
  resolveDomainQuickPick,
  supportedResearchScope,
  workspaceEstimateInput,
} from "./domain-overview-workspace-model";
import { useDomainOverviewEstimate } from "./useDomainOverviewEstimate";
import { useDomainOverviewHistory } from "./useDomainOverviewHistory";
import { useDomainOverviewNavigation } from "./useDomainOverviewNavigation";
import { useDomainOverviewRun } from "./useDomainOverviewRun";
import { useDomainOverviewTablePages } from "./useDomainOverviewTablePages";

export function DomainOverviewWorkspace({
  addCompetitorAction,
  analyzeAction,
  context,
  initialEstimate,
  initialOutcome,
  initialScope,
  initialTarget = "",
  loadHistoryAction,
  loadKeywordsPageAction,
  loadPagesPageAction,
  projectId,
  projectRef,
  researchScope = null,
  saveSelectedKeywordsAction,
}: Readonly<DomainOverviewWorkspaceProps>) {
  const t = useTranslations("projectDomainOverview.workspace");
  const uiT = useTranslations("projectDomainOverview.workspace.ui");
  const { addSpend } = useSessionSpend();
  const activeResearchScope = supportedResearchScope(researchScope);
  const providerReady = context.providerStatus === "connected";
  const [target, setTarget] = useState(initialTarget);
  const [storedReport, setStoredReport] = useState<StoredReportSelection | null>(null);
  const [domainScopeOverride, setDomainScopeOverride] = useState<DomainOverviewScope | undefined>(
    domainOverviewScopeForTarget(initialTarget, initialScope),
  );
  const [paymentOption, setPaymentOption] = useState<ActionPaymentOption>();
  const paymentReview = useActionPaymentReview();
  const requestInput = (nextTarget: string, nextScope?: DomainOverviewScope) =>
    workspaceEstimateInput(projectId, nextTarget, activeResearchScope, nextScope, paymentOption);
  const { estimate, scheduleEstimate } = useDomainOverviewEstimate(
    analyzeAction,
    requestInput,
    initialEstimate,
  );
  const navigation = useDomainOverviewNavigation({
    projectRef,
    target,
    domainScope: domainScopeOverride,
    researchScope,
    activeResearchScope,
    setTarget,
    setScope: setDomainScopeOverride,
  });
  const run = useDomainOverviewRun({
    analyzeAction,
    initialOutcome,
    paymentReview,
    requestInput,
    target,
    scope: domainScopeOverride,
    ready: Boolean(activeResearchScope),
    addSpend,
    onSuccess: navigation.acceptReport,
  });
  const { outcome, setOutcome, submitting, analyze } = run;
  const report = reportFrom(outcome);
  const reviewAction =
    <R,>(action: (input: unknown) => Promise<R>) =>
    (input: unknown) =>
      paymentReview.request(
        action,
        input as Record<string, unknown> & { projectId: string },
        report?.target ?? target,
      );
  const tablePages = useDomainOverviewTablePages({
    activeResearchScope,
    addSpend,
    estimate,
    loadKeywordsPageAction: reviewAction(loadKeywordsPageAction),
    loadPagesPageAction: reviewAction(loadPagesPageAction),
    projectId,
    report,
    setOutcome,
  });
  const historyState = useDomainOverviewHistory({
    activeResearchScope,
    addSpend,
    estimate,
    loadHistoryAction: reviewAction(loadHistoryAction),
    projectId,
    report,
  });
  const recentTargets = filterDomainRecentTargets(context.recentTargets, activeResearchScope);

  function applyTarget(nextTarget: string, options?: { scopeOverride?: DomainOverviewScope }) {
    const nextScope = options
      ? options.scopeOverride
      : domainOverviewScopeForTarget(nextTarget, domainScopeOverride);
    setTarget(nextTarget);
    if (nextScope !== domainScopeOverride) setDomainScopeOverride(nextScope);
    if (activeResearchScope) scheduleEstimate(nextTarget, nextScope);
  }
  function handleQuickPickSelect(domain: string) {
    const pick = resolveDomainQuickPick(target, domainScopeOverride, domain);
    if (submitting || !pick.changed) return;
    setStoredReport(null);
    run.clearReport();
    applyTarget(domain, { scopeOverride: pick.nextScope });
  }

  const blockedState = domainOverviewBlockedState(
    context.providerStatus,
    researchScope,
    activeResearchScope,
    outcome,
  );

  const displayedReport =
    storedReport?.surface === "domain_overview" ? storedReport.report : report;

  return (
    <section aria-label={t("aria")} className="grid min-w-0 gap-4">
      <ProviderAccessGate
        showNotice={Boolean(report)}
        surface="domain"
        blocked={
          context.providerStatus === "no_provider" || context.providerStatus === "needs_reauth"
        }
        reconnect={context.providerStatus === "needs_reauth"}
        providers={context.supportingProviders}
        href={appPath(projectRef, "providers")}
      >
        <DomainOverviewAnalyzeCard
          compact={Boolean(report || storedReport)}
          catalogScopes={context.catalogScopes}
          estimate={estimate}
          loadedScope={displayedReport?.scope}
          loadedTarget={displayedReport?.target}
          onResearchScopeChange={navigation.changeResearchScope}
          onScopeChange={(next) => applyTarget(target, { scopeOverride: next })}
          onSubmit={(next, fresh) => {
            setStoredReport(null);
            void analyze(next, fresh);
          }}
          disabled={run.draftUnresolved}
          onPaymentOptionChange={(option) => {
            setPaymentOption(option);
            scheduleEstimate(target, domainScopeOverride, option.id);
          }}
          onTargetChange={(nextTarget) => applyTarget(nextTarget)}
          researchScope={researchScope}
          scopeOverride={domainScopeOverride}
          submitting={submitting}
          target={target}
          trackedScopes={context.trackedScopes}
        />
      </ProviderAccessGate>
      <CompetitorQuickPickStrip
        activeTarget={effectiveDomainOverviewTarget(target, domainScopeOverride)?.target ?? target}
        competitorDomains={context.competitorDomains}
        disabled={submitting}
        onSelectDomain={handleQuickPickSelect}
        projectDomain={context.defaultTarget}
      />
      <ActionPaymentModal review={paymentReview} />
      <StoredReportHistory
        onOpen={setStoredReport}
        projectRef={projectRef}
        surface="domain_overview"
      />
      <DomainOverviewFailedAttempt
        failure={run.failure}
        showState={Boolean(report)}
        projectRef={projectRef}
        researchScope={researchScope}
      />
      <DomainOverviewRecentTargets
        currentTarget={report?.target}
        onOpen={(recent) => {
          setStoredReport(null);
          navigation.openRecent(recent);
        }}
        targets={recentTargets}
      />
      {storedReport?.surface === "domain_overview" ? (
        <StoredDomainOverviewView
          archive
          projectDomain={context.defaultTarget || undefined}
          projectRef={projectId}
          result={storedReport.report}
        />
      ) : submitting && !report ? (
        <DomainOverviewResultsLoading ariaLabel={uiT("loading")} />
      ) : report && activeResearchScope ? (
        <DomainOverviewResults
          history={historyState.history?.data ?? null}
          historyBlocked={historyState.historyBlocked}
          historyPayment={historyState.historyPayment}
          tableBlocked={tablePages.tableBlocked}
          tablePayments={tablePages.tablePayments}
          refreshing={submitting}
          refreshInput={
            activeResearchScope
              ? { ...requestInput(report.target, report.scope), fresh: true }
              : null
          }
          {...buildDomainOverviewResultActionProps({
            analyzeAction,
            canRun: providerReady && !run.reportUnresolved,
            historyQuoteInput: historyState.historyQuoteInput,
            loadHistory: historyState.loadHistory,
            loadHistoryAction,
            loadKeywordsPageAction,
            loadMore: tablePages.loadMore,
            loadPagesPageAction,
            onRefresh: () => void analyze(report.target, true, report.scope),
            tableQuoteInputs: tablePages.tableQuoteInputs,
          })}
          historyError={historyState.historyError}
          historyEstimateCents={estimate.historyCostCents}
          historyLoading={historyState.historyLoading}
          addCompetitorAction={addCompetitorAction}
          canTrackCompetitor={context.canTrackCompetitor}
          competitorDomains={context.competitorDomains}
          projectDomain={context.defaultTarget || undefined}
          projectRef={projectRef}
          report={report}
          researchScope={activeResearchScope}
          saveSelectedKeywordsAction={saveSelectedKeywordsAction}
          tableError={tablePages.tableError}
          tableFetchedCount={tablePages.tableFetchedCount}
          tableHasMore={tablePages.tableHasMore}
          tableLoading={tablePages.loadingTable}
        />
      ) : blockedState === "no_provider" || blockedState === "needs_reauth" ? (
        <ProviderAccessEmptyState
          surface="domain"
          href={appPath(projectRef, "providers")}
          providers={context.supportingProviders}
          reconnect={blockedState === "needs_reauth"}
        />
      ) : (
        <DomainOverviewStatePanel
          charged={failureCharge(outcome)}
          onRetry={
            activeResearchScope && blockedState === "lookup_failed" && !run.draftUnresolved
              ? () => void analyze()
              : undefined
          }
          projectRef={projectRef}
          researchScope={researchScope}
          resetAt={failureResetAt(outcome)}
          state={blockedState ?? "idle"}
          target={target}
        />
      )}
    </section>
  );
}
