import { SEARCH_INSIGHTS_AI_SEARCH_TYPES } from "@/lib/search-insights/constants";
import {
  type AiSearchAlertEvidence,
  type AiSearchAlertPage,
  readAiSearchAlertEvidence,
} from "./ai-search-evidence";
import {
  type AlertSubject,
  isKeyedAlertSubject,
  KEYWORD_ALERT_SUBJECT,
  type KeyedAlertSubject,
  SEARCH_PROPERTY_ALERT_SUBJECT,
} from "./alert-subject";
import { AI_SEARCH_METRIC_CHANGE } from "./schema";

/** A non-keyword event whose subject kind, stored condition and evidence version are all known. */
export type KeyedAlertEvent = {
  conditionType: typeof AI_SEARCH_METRIC_CHANGE;
  evidence: AiSearchAlertEvidence;
  subject: KeyedAlertSubject;
};

function storedCondition(payload: unknown) {
  return payload && typeof payload === "object" && "condition" in payload
    ? String(payload.condition)
    : "";
}

/**
 * Dispatches on the subject kind and the condition stored with the event, not on the
 * rule's current condition. Any other pair, or evidence of an unknown version, returns
 * null: callers log and skip the event and never fall back to keyword rendering.
 */
function readEvent(
  subject: AlertSubject | null,
  payload: unknown,
  pages?: readonly AiSearchAlertPage[],
): KeyedAlertEvent | null {
  if (!subject || subject.kind === KEYWORD_ALERT_SUBJECT) return null;
  switch (`${subject.kind}:${storedCondition(payload)}`) {
    case `${SEARCH_PROPERTY_ALERT_SUBJECT}:${AI_SEARCH_METRIC_CHANGE}`: {
      const evidence = readAiSearchAlertEvidence(payload, pages);
      const surface = SEARCH_INSIGHTS_AI_SEARCH_TYPES.some((type) => type === subject.scope);
      return evidence && surface
        ? { conditionType: AI_SEARCH_METRIC_CHANGE, evidence, subject }
        : null;
    }
    default:
      return null;
  }
}

export function readKeyedAlertEvent(
  subject: AlertSubject | null,
  payload: unknown,
  pages: readonly AiSearchAlertPage[],
) {
  return readEvent(subject, payload, pages);
}

/** Reads a keyed event back from serialized JSON such as a bell payload. */
export function readSerializedKeyedAlertEvent(data: { evidence?: unknown; subject?: unknown }) {
  return isKeyedAlertSubject(data.subject) ? readEvent(data.subject, data.evidence) : null;
}

export function logSkippedAlertEvent(reader: string, alertId: string, subjectKind: string) {
  console.error("[alerts] skipped an alert event with an unknown subject or evidence", {
    alertId,
    reader,
    subjectKind,
  });
}
