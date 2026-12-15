"use client";

import { unresolvedPayment } from "@/components/action-payment/unresolved-payment";
import type { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import type { AnalyzeDomainOverviewAction } from "@/lib/actions/domain-overview";
import type { DomainOverviewReport, DomainOverviewScope } from "@/lib/domain-overview/types";
import { useRef, useState } from "react";
import {
  type DomainOverviewUiOutcome,
  detectedDomainScope,
  effectiveDomainOverviewIdentity,
  reportFrom,
} from "./domain-overview-workspace-model";

function addIdentity(current: ReadonlySet<string>, identity: string): ReadonlySet<string> {
  if (current.has(identity)) return current;
  const next = new Set(current);
  next.add(identity);
  return next;
}

function removeIdentity(current: ReadonlySet<string>, identity: string): ReadonlySet<string> {
  if (!current.has(identity)) return current;
  const next = new Set(current);
  next.delete(identity);
  return next;
}

export function useDomainOverviewRun({
  analyzeAction,
  initialOutcome,
  paymentReview,
  requestInput,
  target,
  scope,
  ready,
  addSpend,
  onSuccess,
}: {
  analyzeAction: AnalyzeDomainOverviewAction;
  initialOutcome: DomainOverviewUiOutcome | null;
  paymentReview: ReturnType<typeof useActionPaymentReview>;
  requestInput: (
    target: string,
    scope?: DomainOverviewScope,
  ) => Record<string, unknown> & { projectId: string };
  target: string;
  scope?: DomainOverviewScope;
  ready: boolean;
  addSpend: (value: number) => void;
  onSuccess: (report: DomainOverviewReport) => void;
}) {
  const [outcome, setOutcome] = useState(initialOutcome);
  const [failure, setFailure] = useState<Extract<DomainOverviewUiOutcome, { ok: false }> | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [unresolvedIdentities, setUnresolvedIdentities] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const unresolvedRef = useRef<ReadonlySet<string>>(unresolvedIdentities);
  function updateUnresolved(updater: (current: ReadonlySet<string>) => ReadonlySet<string>) {
    const next = updater(unresolvedRef.current);
    unresolvedRef.current = next;
    setUnresolvedIdentities(next);
  }
  async function analyze(nextTarget = target, fresh = false, nextScope = scope) {
    const effectiveScope = detectedDomainScope(nextTarget) === "root" ? undefined : nextScope;
    const nextIdentity = effectiveDomainOverviewIdentity(nextTarget, effectiveScope);
    if (!ready || unresolvedRef.current.has(nextIdentity)) return;
    setSubmitting(true);
    setFailure(null);
    try {
      const result = await paymentReview.request(
        analyzeAction,
        { ...requestInput(nextTarget, effectiveScope), fresh },
        nextTarget,
      );
      if (!result) return;
      if ("estimate" in result) return;
      addSpend(result.costCents);
      updateUnresolved((current) =>
        unresolvedPayment(result)
          ? addIdentity(current, nextIdentity)
          : removeIdentity(current, nextIdentity),
      );
      setOutcome((current) => (result.ok || !reportFrom(current) ? result : current));
      if (result.ok) onSuccess(result);
      else setFailure(result);
    } catch {
      const failed = { charged: null, ok: false, reason: "lookup_failed" } as const;
      updateUnresolved((current) => addIdentity(current, nextIdentity));
      setFailure(failed);
      setOutcome((current) => (reportFrom(current) ? current : failed));
    } finally {
      setSubmitting(false);
    }
  }
  const report = reportFrom(outcome);
  const draftScope = detectedDomainScope(target) === "root" ? undefined : scope;
  const draftUnresolved = unresolvedIdentities.has(
    effectiveDomainOverviewIdentity(target, draftScope),
  );
  const reportUnresolved =
    report !== null &&
    unresolvedIdentities.has(effectiveDomainOverviewIdentity(report.target, report.scope));
  return {
    outcome,
    setOutcome,
    submitting,
    analyze,
    failure,
    draftUnresolved,
    reportUnresolved,
    clearReport: () => {
      setOutcome(null);
      setFailure(null);
    },
    clearUnresolved: () => updateUnresolved(() => new Set()),
  };
}
