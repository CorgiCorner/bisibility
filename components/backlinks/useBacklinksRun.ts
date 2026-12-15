"use client";

import { unresolvedPayment } from "@/components/action-payment/unresolved-payment";
import type { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import type { ActionPaymentReceipt } from "@/lib/action-payment/contract";
import type { AnalyzeBacklinksAction, AnalyzeBacklinksActionInput } from "@/lib/actions/backlinks";
import {
  type BacklinksFailedSummary,
  type BacklinksSnapshot,
  isBacklinksEstimate,
  isBacklinksFailedSummary,
} from "@/lib/backlinks/types";
import { budgetDenialReason } from "@/lib/metering/budget-denial";
import type { BacklinkTargetScope } from "@/lib/providers/types";
import { useRef, useState } from "react";
import {
  type BacklinksAnalyzeRequest,
  type BacklinksLimit,
  effectiveBacklinksIdentity,
  type RecentBacklinksTarget,
} from "./backlinks-workspace-model";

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

export function useBacklinksRun({
  analyzeAction,
  initialSnapshot = null,
  requestInput,
  scope,
  target,
  resultLimit,
  paymentReview,
  addSpend,
  rememberTarget,
}: {
  analyzeAction: AnalyzeBacklinksAction;
  initialSnapshot?: BacklinksSnapshot | null;
  requestInput: (
    target: string,
    overrides?: Partial<AnalyzeBacklinksActionInput>,
  ) => AnalyzeBacklinksActionInput;
  scope: BacklinkTargetScope;
  target: string;
  resultLimit: BacklinksLimit;
  paymentReview: ReturnType<typeof useActionPaymentReview>;
  addSpend: (value: number) => void;
  rememberTarget: (target: RecentBacklinksTarget) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [snapshot, setSnapshot] = useState<BacklinksSnapshot | null>(initialSnapshot);
  const [failure, setFailure] = useState(false);
  const [unresolvedIdentities, setUnresolvedIdentities] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const unresolvedRef = useRef<ReadonlySet<string>>(unresolvedIdentities);
  const [failurePayment, setFailurePayment] = useState<ActionPaymentReceipt>();
  const [walletBudgetBlocked, setWalletBudgetBlocked] = useState(false);
  const [cacheMissNotice, setCacheMissNotice] = useState(false);
  const [budgetReason, setBudgetReason] = useState<ReturnType<typeof budgetDenialReason>>();
  const [failedSummary, setFailedSummary] = useState<BacklinksFailedSummary | null>(null);
  function updateUnresolved(updater: (current: ReadonlySet<string>) => ReadonlySet<string>) {
    const next = updater(unresolvedRef.current);
    unresolvedRef.current = next;
    setUnresolvedIdentities(next);
  }
  function clearReport() {
    setSnapshot(null);
    setFailure(false);
    setCacheMissNotice(false);
    setFailurePayment(undefined);
    setBudgetReason(undefined);
    setWalletBudgetBlocked(false);
    setFailedSummary(null);
  }
  function clearResult() {
    updateUnresolved(() => new Set());
    clearReport();
  }
  const draftUnresolved = unresolvedIdentities.has(effectiveBacklinksIdentity(target, scope));
  const snapshotUnresolved =
    snapshot !== null &&
    unresolvedIdentities.has(effectiveBacklinksIdentity(snapshot.target, snapshot.targetScope));
  async function analyze(request: BacklinksAnalyzeRequest = {}) {
    const overrides = request.overrides ?? {};
    const nextTarget = request.target ?? target;
    const input = requestInput(nextTarget, { ...overrides, fresh: request.fresh ?? false });
    const nextIdentity = effectiveBacklinksIdentity(nextTarget, input.targetScope ?? "site");
    if (unresolvedRef.current.has(nextIdentity)) return;
    setSubmitting(true);
    setFailure(false);
    setCacheMissNotice(false);
    setFailurePayment(undefined);
    setBudgetReason(undefined);
    setWalletBudgetBlocked(false);
    setFailedSummary(null);
    try {
      const outcome =
        request.fallbackOnCostLimit && input.maxCostCents === 0 && !input.fresh
          ? await analyzeAction({ ...input, estimateOnly: false, requirePayment: true })
          : await paymentReview.request(analyzeAction, input, nextTarget, (value, option) => ({
              ...value,
              provider: option.providerId,
              paymentOptionId: option.id,
            }));
      if (!outcome) return;
      updateUnresolved((current) =>
        unresolvedPayment(outcome)
          ? addIdentity(current, nextIdentity)
          : removeIdentity(current, nextIdentity),
      );
      if (isBacklinksFailedSummary(outcome)) {
        setFailedSummary(outcome);
        setFailurePayment(outcome.payment);
        return;
      }
      if (!outcome.ok) {
        setFailurePayment("payment" in outcome ? outcome.payment : undefined);
        setBudgetReason(budgetDenialReason(outcome));
        setWalletBudgetBlocked(outcome.reason === "wallet_budget_exhausted");
        if (
          request.fallbackOnCostLimit &&
          (outcome.reason === "cost_limit_exceeded" || outcome.reason === "payment_quote_required")
        ) {
          setCacheMissNotice(true);
          return;
        }
        setFailure(true);
        return;
      }
      if (isBacklinksEstimate(outcome)) {
        setFailure(true);
        return;
      }
      addSpend(outcome.costCents);
      rememberTarget({
        cachedUntil: outcome.cachedUntil,
        fetchedAt: outcome.fetchedAt,
        includeSubdomains: outcome.includeSubdomains,
        provider: outcome.provider,
        resultLimit: overrides.resultLimit ?? resultLimit,
        target: outcome.target,
        targetScope: outcome.targetScope,
        payment: outcome.payment,
        originalPayment: outcome.originalPayment,
      });
      setSnapshot(outcome);
    } catch {
      updateUnresolved((current) => addIdentity(current, nextIdentity));
      setFailure(true);
    } finally {
      setSubmitting(false);
    }
  }
  return {
    draftUnresolved,
    snapshotUnresolved,
    analyze,
    submitting,
    snapshot,
    setSnapshot,
    cacheMissNotice,
    setCacheMissNotice,
    failure,
    failurePayment,
    walletBudgetBlocked,
    budgetReason,
    failedSummary,
    clearReport,
    clearResult,
  };
}
