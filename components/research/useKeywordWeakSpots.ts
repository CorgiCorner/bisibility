"use client";

import { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import type { assessActionPaymentsAction } from "@/lib/actions/action-payment";
import type {
  FindKeywordWeakSpotsAction,
  FindKeywordWeakSpotsActionInput,
  FindKeywordWeakSpotsActionResult,
} from "@/lib/actions/keyword-weak-spots";
import type { KeywordResearchRow } from "@/lib/keyword-research/types";
import {
  isKeywordWeakSpotsEstimate,
  type KeywordSerpStrength,
  type KeywordWeakSpotsSuccess,
  WEAK_SPOT_MAX_KEYWORDS,
} from "@/lib/keyword-research/weak-spots";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { researchKeywordIdentity } from "./research-workspace-model";
import type { WeakSpotFailure, WeakSpotNotice } from "./weak-spot-controls";

type CheckInput = {
  connectionId?: string;
  fresh?: boolean;
  keywords: string[];
  locationKey: string;
};
type Scoped<Value> = { locationKey: string; value: Value };

function resultKey(locationKey: string, keyword: string) {
  return `${locationKey}\n${researchKeywordIdentity(keyword)}`;
}

function resultNotice(outcome: KeywordWeakSpotsSuccess, keywords: string[]): WeakSpotNotice | null {
  if (outcome.failedCount === 0 && !outcome.ranksUnavailable) return null;
  return {
    failed: outcome.failedCount,
    keywords,
    kind: "result",
    ranksUnavailable: outcome.ranksUnavailable,
    stopped: outcome.stopped,
    total: keywords.length,
  };
}

/** Adds results from this visit. A stored check wins only when it is newer. */
export function mergeWeakSpotRows(
  rows: KeywordResearchRow[],
  results: ReadonlyMap<string, KeywordSerpStrength>,
  locationKey: string,
): KeywordResearchRow[] {
  if (results.size === 0) return rows;
  return rows.map((row) => {
    const checked = results.get(resultKey(locationKey, row.keyword));
    if (!checked) return row;
    const stored = row.serpStrength;
    return stored && Date.parse(stored.checkedAt) > Date.parse(checked.checkedAt)
      ? row
      : { ...row, serpStrength: checked };
  });
}

/** Owns the estimate, the confirmed run and the results, which outlive the open research tab. */
export function useKeywordWeakSpots({
  action,
  addSpend,
  assessPaymentsAction,
  projectId,
}: {
  action?: FindKeywordWeakSpotsAction;
  addSpend: (costCents: number) => void;
  assessPaymentsAction?: typeof assessActionPaymentsAction;
  projectId: string;
}) {
  const t = useTranslations("projectResearch.weakSpots");
  const review = useActionPaymentReview(assessPaymentsAction);
  const sequence = useRef(0);
  const executing = useRef(false);
  const [results, setResults] = useState<ReadonlyMap<string, KeywordSerpStrength>>(new Map());
  const [running, setRunning] = useState<Scoped<ReadonlySet<string>> | null>(null);
  const [notice, setNotice] = useState<Scoped<WeakSpotNotice> | null>(null);

  function store(outcome: KeywordWeakSpotsSuccess, locationKey: string) {
    setResults((current) => {
      const next = new Map(current);
      for (const { keyword, serpStrength } of outcome.rows) {
        if (serpStrength) next.set(resultKey(locationKey, keyword), serpStrength);
      }
      return next;
    });
  }

  async function check({ connectionId, fresh, keywords, locationKey }: CheckInput) {
    if (!action || executing.current) return;
    if (keywords.length === 0 || keywords.length > WEAK_SPOT_MAX_KEYWORDS) return;
    const revision = ++sequence.current;
    const fail = (failure: WeakSpotFailure) =>
      setNotice({ locationKey, value: { failure, keywords, kind: "failure" } });
    // An estimate that cannot be priced has nothing to confirm, so the reason replaces the dialog.
    const call = async (input: unknown): Promise<FindKeywordWeakSpotsActionResult> => {
      const { requirePayment: _requirePayment, ...request } =
        input as FindKeywordWeakSpotsActionInput & { requirePayment?: boolean };
      if (!request.estimateOnly) {
        executing.current = true;
        setRunning({ locationKey, value: new Set(keywords) });
      }
      const outcome = await action(request);
      if (request.estimateOnly && !outcome.ok && sequence.current === revision) {
        fail(outcome);
        review.close();
      }
      return outcome;
    };
    setNotice(null);
    try {
      const outcome = await review.request(
        call,
        {
          ...(connectionId ? { connectionId } : {}),
          ...(fresh ? { fresh } : {}),
          keywords,
          locationKey,
          projectId,
        },
        t("quote", { count: keywords.length }),
        (input, option) => ({
          ...input,
          connectionId: option.connectionId,
          paymentOptionId: option.id,
        }),
      );
      if (!outcome) return;
      if (!outcome.ok) {
        // A run can fail after some pages were bought.
        if ("costCents" in outcome && outcome.costCents) addSpend(outcome.costCents);
        return fail(outcome);
      }
      if (isKeywordWeakSpotsEstimate(outcome)) return fail({ ok: false, reason: "lookup_failed" });
      addSpend(outcome.costCents);
      store(outcome, locationKey);
      const value = resultNotice(outcome, keywords);
      setNotice(value ? { locationKey, value } : null);
    } catch {
      fail({ ok: false, reason: "lookup_failed" });
    } finally {
      if (sequence.current === revision) {
        sequence.current += 1;
        executing.current = false;
        setRunning(null);
      }
    }
  }

  return {
    busy: running !== null,
    check,
    dismissNotice: () => setNotice(null),
    noticeFor: (locationKey: string) => (notice?.locationKey === locationKey ? notice.value : null),
    results,
    review,
    runningFor: (locationKey: string) =>
      running?.locationKey === locationKey ? running.value : null,
  };
}
