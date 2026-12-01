/**
 * Google serves altered ("poisoned") organic results to automated collection. With this field
 * DataForSEO compares the first page with Google's Web-mode page and restores the affected
 * organic results. It is billed as one extra SERP page at the task's mode and priority on every
 * task, whatever the depth, and it cannot be combined with a Web-mode `udm` parameter.
 * https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/
 * https://docs.dataforseo.com/v3/serp/google/organic/task_post/
 */
export const RESOLVE_POISONED_RESULTS_FIELD = "resolve_poisoned_results";

/** Spread into a Google organic rank task that asks for the unaltered results page. */
export const RESOLVE_POISONED_RESULTS = { [RESOLVE_POISONED_RESULTS_FIELD]: true } as const;

/**
 * Absent or true keeps the historical default. False omits the field, so the task is priced as one
 * page and is not read a second time.
 */
export function resolvePoisonedResults(restore: boolean | null | undefined) {
  return restore === false ? {} : RESOLVE_POISONED_RESULTS;
}

/** `checks` marker on an organic item that DataForSEO restored or added from the Web-mode page. */
export const FROM_WEB_CHECK = "from_web";
