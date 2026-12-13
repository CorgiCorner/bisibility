/**
 * What a triggered alert is about. A keyword event keeps its keyword and rank-check
 * identity. Every other kind names its subject with a neutral key, a scope and an
 * occurrence, so a new kind is an additional enum value rather than new columns.
 */
export const KEYWORD_ALERT_SUBJECT = "keyword";
export const SEARCH_PROPERTY_ALERT_SUBJECT = "search_property";

export type KeywordAlertSubject = {
  keywordId: string;
  kind: typeof KEYWORD_ALERT_SUBJECT;
  rankCheckId: string | null;
};

/**
 * `key` is the normalized Search Console property, `scope` the search type and
 * `occurrence` the finalized period end as an ISO date. A kind without a natural
 * scope must store one fixed documented value, never NULL, or the unique key
 * would stop deduplicating it.
 */
export type SearchPropertyAlertSubject = {
  key: string;
  kind: typeof SEARCH_PROPERTY_ALERT_SUBJECT;
  occurrence: string;
  scope: string;
};

export type KeyedAlertSubject = SearchPropertyAlertSubject;
export type AlertSubject = KeywordAlertSubject | KeyedAlertSubject;

type SubjectColumns = {
  keywordId: string | null;
  occurrenceKey: string | null;
  rankCheckId: string | null;
  subjectKey: string | null;
  subjectKind: string;
  subjectScope: string | null;
};

export function alertSubjectColumns(subject: AlertSubject) {
  if (subject.kind === KEYWORD_ALERT_SUBJECT) {
    return {
      keywordId: subject.keywordId,
      occurrenceKey: null,
      rankCheckId: subject.rankCheckId,
      subjectKey: null,
      subjectKind: subject.kind,
      subjectScope: null,
    };
  }
  return {
    keywordId: null,
    occurrenceKey: subject.occurrence,
    rankCheckId: null,
    subjectKey: subject.key,
    subjectKind: subject.kind,
    subjectScope: subject.scope,
  };
}

/** Same-occurrence identity used before insert; null when only the unique key can decide. */
export function alertSubjectIdentityWhere(ruleId: string, subject: AlertSubject) {
  if (subject.kind === KEYWORD_ALERT_SUBJECT) {
    return subject.rankCheckId == null
      ? null
      : { keywordId: subject.keywordId, rankCheckId: subject.rankCheckId, ruleId };
  }
  return {
    occurrenceKey: subject.occurrence,
    ruleId,
    subjectKey: subject.key,
    subjectKind: subject.kind,
    subjectScope: subject.scope,
  };
}

/**
 * Reader boundary for stored rows. An unknown kind, written by a newer release or
 * with incomplete identity, returns null so callers skip it instead of treating it
 * as a keyword event.
 */
export function readAlertSubject(row: SubjectColumns): AlertSubject | null {
  switch (row.subjectKind) {
    case KEYWORD_ALERT_SUBJECT:
      return row.keywordId
        ? { keywordId: row.keywordId, kind: KEYWORD_ALERT_SUBJECT, rankCheckId: row.rankCheckId }
        : null;
    case SEARCH_PROPERTY_ALERT_SUBJECT:
      return row.subjectKey && row.subjectScope && row.occurrenceKey
        ? {
            key: row.subjectKey,
            kind: SEARCH_PROPERTY_ALERT_SUBJECT,
            occurrence: row.occurrenceKey,
            scope: row.subjectScope,
          }
        : null;
    default:
      return null;
  }
}

export function isKeyedAlertSubject(value: unknown): value is KeyedAlertSubject {
  if (!value || typeof value !== "object") return false;
  const subject = value as Record<string, unknown>;
  return (
    subject.kind === SEARCH_PROPERTY_ALERT_SUBJECT &&
    [subject.key, subject.scope, subject.occurrence].every(
      (part) => typeof part === "string" && part.length > 0,
    )
  );
}
