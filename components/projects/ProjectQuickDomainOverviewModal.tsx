"use client";

import { ActionPaymentModal } from "@/components/action-payment/ActionPaymentModal";
import { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import { DomainOverviewAnalyzeCard } from "@/components/domain-overview/DomainOverviewAnalyzeCard";
import { DomainOverviewCacheProvider } from "@/components/domain-overview/DomainOverviewCacheProvider";
import { DomainOverviewFailedAttempt } from "@/components/domain-overview/DomainOverviewFailedAttempt";
import {
  detectedDomainScope,
  EMPTY_DOMAIN_OVERVIEW_ESTIMATE,
  reportUrl,
  supportedResearchScope,
  workspaceEstimateInput,
} from "@/components/domain-overview/domain-overview-workspace-model";
import { useDomainOverviewEstimate } from "@/components/domain-overview/useDomainOverviewEstimate";
import { useDomainOverviewRun } from "@/components/domain-overview/useDomainOverviewRun";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ProviderAccessGate } from "@/components/ui/ProviderAccessGate";
import { Spinner } from "@/components/ui/Spinner";
import type { ActionPaymentOption } from "@/lib/action-payment/contract";
import { analyzeDomainOverviewAction } from "@/lib/actions/domain-overview";
import {
  type QuickDomainOverviewContext,
  readQuickDomainOverviewContextAction,
} from "@/lib/actions/project-quick-check";
import type { DomainOverviewScope } from "@/lib/domain-overview/types";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import type { ResearchScope } from "@/lib/research/scope";
import { appPath } from "@/lib/routing/app-path";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

const noopAddSpend = () => {};

function QuickDomainOverviewBody({
  context,
  onClose,
  project,
}: Readonly<{
  context: QuickDomainOverviewContext;
  onClose: () => void;
  project: ProjectOverviewItem;
}>) {
  const router = useRouter();
  const initialTarget = context.defaultTarget || project.domain;
  const [target, setTarget] = useState(initialTarget);
  const [researchScope, setResearchScope] = useState<ResearchScope | null>(context.defaultScope);
  const [domainScopeOverride, setDomainScopeOverride] = useState<DomainOverviewScope | undefined>(
    undefined,
  );
  const [paymentOption, setPaymentOption] = useState<ActionPaymentOption>();
  const didInitRef = useRef(false);
  const scopeRef = useRef<ResearchScope | null>(context.defaultScope);
  const paymentRef = useRef<ActionPaymentOption | undefined>(undefined);
  const paymentReview = useActionPaymentReview();

  const activeResearchScope = supportedResearchScope(researchScope);
  const requestInput = (nextTarget: string, nextScope = domainScopeOverride) =>
    workspaceEstimateInput(
      project.publicId,
      nextTarget,
      supportedResearchScope(scopeRef.current),
      nextScope,
      paymentRef.current,
    );

  const { estimate, scheduleEstimate } = useDomainOverviewEstimate(
    analyzeDomainOverviewAction,
    requestInput,
    EMPTY_DOMAIN_OVERVIEW_ESTIMATE,
  );
  const run = useDomainOverviewRun({
    analyzeAction: analyzeDomainOverviewAction,
    initialOutcome: null,
    paymentReview,
    requestInput,
    target,
    scope: domainScopeOverride,
    ready: Boolean(activeResearchScope),
    addSpend: noopAddSpend,
    onSuccess: (report) => {
      if (!activeResearchScope) return;
      onClose();
      router.push(
        reportUrl({
          domainScope: report.scope,
          projectRef: project.publicId,
          researchScope: activeResearchScope,
          target: report.target,
        }),
      );
    },
  });

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    if (context.providerStatus !== "connected") return;
    if (!initialTarget.trim() || !supportedResearchScope(context.defaultScope)) return;
    scheduleEstimate(initialTarget, undefined);
  }, [context.defaultScope, context.providerStatus, initialTarget, scheduleEstimate]);

  return (
    <DomainOverviewCacheProvider ttlSeconds={context.cacheTtlSeconds}>
      <ProviderAccessGate
        blocked={context.providerStatus !== "connected"}
        href={appPath(project.publicId, "providers")}
        providers={context.supportingProviders}
        reconnect={context.providerStatus === "needs_reauth"}
        surface="domain"
      >
        <div className="grid min-w-0 gap-3">
          <DomainOverviewAnalyzeCard
            catalogScopes={context.catalogScopes}
            disabled={run.unresolved}
            estimate={estimate}
            onPaymentOptionChange={(option) => {
              paymentRef.current = option;
              setPaymentOption(option);
              if (scopeRef.current?.providerLocationCode != null) {
                scheduleEstimate(target, domainScopeOverride, option.id);
              }
            }}
            onResearchScopeChange={(nextScope) => {
              scopeRef.current = nextScope;
              setResearchScope(nextScope);
              run.clearUnresolved();
              if (nextScope.researchAvailable && nextScope.providerLocationCode != null) {
                scheduleEstimate(target, domainScopeOverride, paymentOption?.id);
              }
            }}
            onScopeChange={(nextScope) => {
              setDomainScopeOverride(nextScope);
              run.clearUnresolved();
              if (activeResearchScope) scheduleEstimate(target, nextScope, paymentOption?.id);
            }}
            onSubmit={(nextTarget, fresh) => void run.analyze(nextTarget, fresh)}
            onTargetChange={(nextTarget) => {
              const nextScope =
                detectedDomainScope(nextTarget) === "root" ? undefined : domainScopeOverride;
              setTarget(nextTarget);
              run.clearUnresolved();
              if (nextScope !== domainScopeOverride) setDomainScopeOverride(nextScope);
              if (activeResearchScope) scheduleEstimate(nextTarget, nextScope, paymentOption?.id);
            }}
            researchScope={researchScope}
            scopeOverride={domainScopeOverride}
            submitting={run.submitting}
            target={target}
            trackedScopes={context.trackedScopes}
          />
          <DomainOverviewFailedAttempt
            failure={run.failure}
            projectRef={project.publicId}
            researchScope={researchScope}
            showState={Boolean(run.failure)}
          />
        </div>
      </ProviderAccessGate>
      <ActionPaymentModal review={paymentReview} />
    </DomainOverviewCacheProvider>
  );
}

export type ProjectQuickDomainOverviewModalProps = {
  onClose: () => void;
  open: boolean;
  project: ProjectOverviewItem | null;
};

export function ProjectQuickDomainOverviewModal({
  onClose,
  open,
  project,
}: Readonly<ProjectQuickDomainOverviewModalProps>) {
  const qt = useTranslations("shell.projectsOverview.quickCheck");
  const actionsT = useTranslations("shell.projectsOverview.actions");
  const preflightT = useTranslations("shared.rankPreflight");
  const [state, setState] = useState<{
    context: QuickDomainOverviewContext;
    projectId: string;
  } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  const projectId = project?.publicId ?? null;
  const activeContext = open && projectId && state?.projectId === projectId ? state.context : null;
  const hasError = open && projectId !== null && failedFor === projectId && !activeContext;

  const loadContext = useCallback((id: string, isCurrent: () => boolean) => {
    setFailedFor(null);
    void readQuickDomainOverviewContextAction({ projectId: id })
      .then((context) => {
        if (isCurrent()) {
          setFailedFor(null);
          setState({ context, projectId: id });
        }
      })
      .catch(() => {
        if (isCurrent()) {
          setState(null);
          setFailedFor(id);
        }
      });
  }, []);

  useEffect(() => {
    if (!open || !projectId) {
      setState(null);
      setFailedFor(null);
      return;
    }
    let active = true;
    loadContext(projectId, () => active);
    return () => {
      active = false;
    };
  }, [loadContext, open, projectId]);

  return (
    <Modal
      description={
        project ? `${project.name}${project.domain ? ` · ${project.domain}` : ""}` : undefined
      }
      headerDivider
      onClose={onClose}
      open={open && project !== null}
      title={qt("domainOverviewTitle")}
      width={680}
    >
      {hasError && project ? (
        <div className="grid gap-3">
          <p className="m-0 text-sm text-red-text" role="alert">
            {qt("contextLoadError")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (projectId) loadContext(projectId, () => true);
              }}
              size="sm"
              variant="secondary"
            >
              {preflightT("refreshEstimate")}
            </Button>
            <Button
              href={appPath(project.publicId, "domain-overview")}
              onClick={onClose}
              size="sm"
              variant="outline"
            >
              {actionsT("open")}
            </Button>
          </div>
        </div>
      ) : activeContext && project ? (
        <QuickDomainOverviewBody
          context={activeContext}
          key={project.publicId}
          onClose={onClose}
          project={project}
        />
      ) : (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      )}
    </Modal>
  );
}
