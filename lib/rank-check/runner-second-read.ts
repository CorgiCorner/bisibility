import "server-only";
import { ActionPaymentError } from "@/lib/action-payment/token";
import { type ProviderRequestAttribution, providerTagForRead } from "@/lib/provider-usage/tag";
import { providerErrorCodeFromError } from "@/lib/providers/call-error";
import { consumeProviderLimit, writeCooldown } from "@/lib/providers/rate-limit";
import { UnresolvedRedirectError } from "@/lib/providers/serp/unresolved-redirect-error";
import type { ProviderCredentials } from "@/lib/providers/types";
import { isProviderAdmissionRefusal, ProviderUsagePersistenceError } from "@/lib/providers/usage";
import type { RunnerRequestJournal } from "./runner-journal";
import { isProviderThrottleError } from "./runner-support";
import { rankCheckMaxReads, type readRankWithSecondRead } from "./second-read";

type SecondReadOptions = Pick<
  Parameters<typeof readRankWithSecondRead>[0],
  "maxReads" | "repeatAfterFailure" | "beforeSecondRead" | "classifySecondReadFailure"
>;

/**
 * Paid-side rules of the second read. It needs the own-credential journal: that journal admits
 * each provider request against what is left of the accepted quote before anything is sent, so a
 * second read can never take a check past its quoted maximum, and it knows whether the charge of
 * the previous request is confirmed. A request with an unknown charge is never followed by another.
 */
export function runnerSecondRead(input: {
  provider: string;
  hosted: boolean;
  restoreAlteredSerpResults?: boolean;
  journal: RunnerRequestJournal | null;
  /** Credits execution. Its latest request cost is the hosted twin of the own-key journal. */
  execution?: { lastRequestCostCents?: number | null } | null;
  credentials: ProviderCredentials;
  projectId?: string;
  accountKey?: string;
}): {
  options: SecondReadOptions;
  readonly started: boolean;
  tagFor: (usage: ProviderRequestAttribution | undefined) => {
    attribution: ProviderRequestAttribution | undefined;
    tag: string | undefined;
  };
} {
  const { journal } = input;
  let started = false;
  let readsSent = 0;
  // Undefined is not a known charge: a missing property must not look like a settled zero.
  const chargeKnown = () =>
    (journal?.started === true && journal.lastRequestCostCents !== null) ||
    input.execution?.lastRequestCostCents != null;
  const stopsCheck = (error: unknown) =>
    error instanceof ProviderUsagePersistenceError || error instanceof ActionPaymentError;
  return {
    get started() {
      return started;
    },
    tagFor(usage: ProviderRequestAttribution | undefined) {
      const second = readsSent > 0;
      readsSent += 1;
      if (!usage) return { attribution: usage, tag: undefined };
      const tag = second ? providerTagForRead(usage.tag, 2) : usage.tag;
      return { attribution: { ...usage, tag }, tag };
    },
    options: {
      maxReads:
        journal || input.execution
          ? rankCheckMaxReads({
              provider: input.provider,
              hosted: input.hosted,
              restoreAlteredSerpResults: input.restoreAlteredSerpResults,
            })
          : 1,
      repeatAfterFailure: (error) =>
        chargeKnown() &&
        !stopsCheck(error) &&
        !isProviderAdmissionRefusal(error) &&
        !isProviderThrottleError(error) &&
        !(error instanceof UnresolvedRedirectError) &&
        providerErrorCodeFromError(error) === "provider_transient",
      async beforeSecondRead() {
        const gate = await consumeProviderLimit(input.provider, input.credentials, {
          projectId: input.projectId,
        }).catch(() => null);
        started = gate?.success === true;
        return started;
      },
      classifySecondReadFailure(error) {
        if (error instanceof ProviderUsagePersistenceError && error.phase === "admission")
          return "not_sent";
        if (stopsCheck(error)) return "fatal";
        if (isProviderAdmissionRefusal(error)) return "not_sent";
        if (!chargeKnown()) return "fatal";
        if (isProviderThrottleError(error) && input.accountKey) writeCooldown(input.accountKey);
        return "failed";
      },
    },
  };
}
