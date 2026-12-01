"use client";

import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import type { ResearchScope } from "@/lib/research/scope";
import { DomainOverviewStatePanel } from "./DomainOverviewStatePanel";
import {
  type DomainOverviewUiOutcome,
  failureCharge,
  failureState,
} from "./domain-overview-workspace-model";

export function DomainOverviewFailedAttempt({
  failure,
  projectRef,
  researchScope,
  showState,
}: Readonly<{
  failure: Extract<DomainOverviewUiOutcome, { ok: false }> | null;
  projectRef: string;
  researchScope: ResearchScope | null;
  showState: boolean;
}>) {
  if (!failure) return null;
  return (
    <>
      {showState ? (
        <DomainOverviewStatePanel
          charged={failureCharge(failure)}
          projectRef={projectRef}
          researchScope={researchScope}
          state={failureState(failure) ?? "lookup_failed"}
        />
      ) : null}
      {"payment" in failure ? <PaymentChargeLine payment={failure.payment} /> : null}
    </>
  );
}
