"use client";

import { ActionPaymentModal } from "@/components/action-payment/ActionPaymentModal";
import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import { AnalyzeCard } from "@/components/backlinks/AnalyzeCard";
import {
  BacklinksFailedSummary,
  BacklinksRunNotice,
} from "@/components/backlinks/BacklinksFailedSummary";
import type { BacklinksLimit } from "@/components/backlinks/backlinks-workspace-model";
import { useBacklinksEstimate } from "@/components/backlinks/useBacklinksEstimate";
import { useBacklinksRun } from "@/components/backlinks/useBacklinksRun";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ProviderAccessGate } from "@/components/ui/ProviderAccessGate";
import { Spinner } from "@/components/ui/Spinner";
import type { ActionPaymentOption } from "@/lib/action-payment/contract";
import { type AnalyzeBacklinksActionInput, analyzeBacklinksAction } from "@/lib/actions/backlinks";
import {
  type QuickBacklinksContext,
  readQuickBacklinksContextAction,
} from "@/lib/actions/project-quick-check";
import type { BacklinkTargetScope } from "@/lib/providers/types";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { appPath } from "@/lib/routing/app-path";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

const noopAddSpend = () => {};
const noopRememberTarget = () => {};

function QuickBacklinksBody({
  context,
  onClose,
  project,
}: Readonly<{
  context: QuickBacklinksContext;
  onClose: () => void;
  project: ProjectOverviewItem;
}>) {
  const router = useRouter();
  const initialTarget = context.defaultTarget || project.domain;
  const [target, setTarget] = useState(initialTarget);
  const [scope, setScope] = useState<BacklinkTargetScope>("site");
  const [resultLimit, setResultLimit] = useState<BacklinksLimit>(100);
  const [includeSubdomains, setIncludeSubdomains] = useState(true);
  const [provider, setProvider] = useState(context.providers?.[0]?.value);
  const [, setPaymentOption] = useState<ActionPaymentOption>();
  const didInitRef = useRef(false);
  const paymentRef = useRef<ActionPaymentOption | undefined>(undefined);
  const providerRef = useRef<string | undefined>(context.providers?.[0]?.value);
  const paymentReview = useActionPaymentReview();

  const requestInput = (
    nextTarget: string,
    overrides: Partial<AnalyzeBacklinksActionInput> = {},
  ): AnalyzeBacklinksActionInput => ({
    includeSubdomains,
    mode: "as_is",
    projectId: project.publicId,
    ...(providerRef.current ? { provider: providerRef.current } : {}),
    ...(paymentRef.current
      ? { paymentOptionId: paymentRef.current.id, provider: paymentRef.current.providerId }
      : {}),
    resultLimit,
    target: nextTarget,
    targetScope: scope,
    ...overrides,
  });

  const { estimate, scheduleEstimate } = useBacklinksEstimate(analyzeBacklinksAction, requestInput);
  const run = useBacklinksRun({
    analyzeAction: analyzeBacklinksAction,
    requestInput,
    scope,
    target,
    resultLimit,
    paymentReview,
    addSpend: noopAddSpend,
    rememberTarget: noopRememberTarget,
  });

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    if (context.providerStatus !== "connected" || !initialTarget.trim()) return;
    scheduleEstimate(initialTarget);
  }, [context.providerStatus, initialTarget, scheduleEstimate]);

  useEffect(() => {
    if (!run.snapshot) return;
    onClose();
    router.push(
      `${appPath(project.publicId, "backlinks")}?target=${encodeURIComponent(run.snapshot.target)}`,
    );
  }, [onClose, project.publicId, router, run.snapshot]);

  return (
    <>
      <ProviderAccessGate
        blocked={context.providerStatus !== "connected"}
        href={appPath(project.publicId, "providers")}
        providers={context.supportingProviders}
        reconnect={context.providerStatus === "needs_reauth"}
        surface="backlinks"
      >
        <div className="grid min-w-0 gap-3">
          <AnalyzeCard
            disabled={run.draftUnresolved}
            estimate={estimate}
            includeSubdomains={includeSubdomains}
            onIncludeSubdomainsChange={(value) => {
              setIncludeSubdomains(value);
              scheduleEstimate(target, { includeSubdomains: value });
            }}
            onLimitChange={(limit) => {
              setResultLimit(limit);
              scheduleEstimate(target, { resultLimit: limit });
            }}
            onPaymentOptionChange={(option) => {
              paymentRef.current = option;
              setPaymentOption(option);
              scheduleEstimate(target, {
                paymentOptionId: option.id,
                provider: option.providerId,
              });
            }}
            onProviderChange={(next) => {
              providerRef.current = next;
              paymentRef.current = undefined;
              setProvider(next);
              setPaymentOption(undefined);
              run.clearResult();
              scheduleEstimate(target, { provider: next });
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
            onSubmit={() => void run.analyze()}
            onTargetChange={(nextTarget) => {
              setTarget(nextTarget);
              run.clearReport();
              scheduleEstimate(nextTarget);
            }}
            provider={provider}
            providers={context.providers}
            resultLimit={resultLimit}
            scope={scope}
            submitting={run.submitting}
            target={target}
          />
          {run.failurePayment && !run.failedSummary ? (
            <PaymentChargeLine payment={run.failurePayment} />
          ) : null}
          {run.failedSummary ? <BacklinksFailedSummary evidence={run.failedSummary} /> : null}
          <BacklinksRunNotice
            budgetReason={run.budgetReason}
            failed={Boolean(run.failure)}
            walletBudgetBlocked={run.walletBudgetBlocked}
          />
        </div>
      </ProviderAccessGate>
      <ActionPaymentModal review={paymentReview} />
    </>
  );
}

export type ProjectQuickBacklinksModalProps = {
  onClose: () => void;
  open: boolean;
  project: ProjectOverviewItem | null;
};

export function ProjectQuickBacklinksModal({
  onClose,
  open,
  project,
}: Readonly<ProjectQuickBacklinksModalProps>) {
  const qt = useTranslations("shell.projectsOverview.quickCheck");
  const actionsT = useTranslations("shell.projectsOverview.actions");
  const preflightT = useTranslations("shared.rankPreflight");
  const [state, setState] = useState<{
    context: QuickBacklinksContext;
    projectId: string;
  } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  const projectId = project?.publicId ?? null;
  const activeContext = open && projectId && state?.projectId === projectId ? state.context : null;
  const hasError = open && projectId !== null && failedFor === projectId && !activeContext;

  const loadContext = useCallback((id: string, isCurrent: () => boolean) => {
    setFailedFor(null);
    void readQuickBacklinksContextAction({ projectId: id })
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
      title={qt("backlinksTitle")}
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
              href={appPath(project.publicId, "backlinks")}
              onClick={onClose}
              size="sm"
              variant="outline"
            >
              {actionsT("open")}
            </Button>
          </div>
        </div>
      ) : activeContext && project ? (
        <QuickBacklinksBody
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
