import type { DataForSeoQueuePriority } from "@/lib/rank-check/queued-config";
import { resolveSerpDepth } from "@/lib/serp/constants";
import type { DataForSeoQueuedTaskInput } from "./dataforseo-queued";
import { resolvePoisonedResults } from "./dataforseo-resolve-poisoned";

export function queuedRankTaskPayload(
  input: DataForSeoQueuedTaskInput,
  priority: DataForSeoQueuePriority,
) {
  return {
    depth: resolveSerpDepth(input.depth),
    device: input.device,
    keyword: input.keyword,
    search_param: "&nfpr=1",
    language_code: input.location.hl,
    ...(input.location.primaryGeoCode === null
      ? { location_name: input.location.primaryGeoName }
      : { location_code: input.location.primaryGeoCode }),
    priority: priority === "high" ? 2 : 1,
    ...resolvePoisonedResults(input.restoreAlteredSerpResults),
    tag: input.attribution.tag,
  };
}
