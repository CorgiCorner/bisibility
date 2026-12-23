import type { AddKeywordDraft } from "./KeywordsGridDialogs";

export function initialAddKeywordDraft(
  canCreate: boolean,
  requestedOpen: boolean,
  returnHref?: string | null,
): AddKeywordDraft {
  return {
    keyword: "",
    open: canCreate && requestedOpen,
    ...(canCreate && requestedOpen && returnHref ? { returnHref } : {}),
    tab: "manual",
  };
}
