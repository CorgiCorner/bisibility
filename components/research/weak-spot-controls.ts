import type { FindKeywordWeakSpotsActionResult } from "@/lib/actions/keyword-weak-spots";

/** `lookup_failed` means the request itself broke, so the charge is not confirmed. */
export type WeakSpotFailure =
  Extract<FindKeywordWeakSpotsActionResult, { ok: false }> | { ok: false; reason: "lookup_failed" };

export type WeakSpotNotice =
  | { failure: WeakSpotFailure; keywords: string[]; kind: "failure" }
  | {
      failed: number;
      keywords: string[];
      kind: "result";
      ranksUnavailable: boolean;
      /** Why the run ended early. It explains missing ranks better than the account does. */
      stopped?: WeakSpotFailure;
      total: number;
    };

/** Absent on read-only pages, which show stored results and never spend money. */
export type WeakSpotControls = {
  busy: boolean;
  check: (keywords: string[], options?: { fresh?: boolean }) => void;
  dismissNotice: () => void;
  notice: WeakSpotNotice | null;
  running: ReadonlySet<string> | null;
};

/** A notice about the one open keyword belongs beside its button, not above the table. */
export function noticeBelongsToKeyword(notice: WeakSpotNotice | null, keyword?: string | null) {
  return Boolean(
    notice && keyword && notice.keywords.length === 1 && notice.keywords[0] === keyword,
  );
}
