import "server-only";

import { prisma } from "@/lib/db/prisma";
import { GSC_GEN_AI_HISTORY_START } from "@/lib/search-insights/constants";
import { dateFromKey } from "@/lib/search-insights/dates";
import {
  coversAiSearchWindow,
  readAiSearchCoveredDates,
} from "@/lib/search-insights/queries/ai-search";
import { ctrOf } from "@/lib/search-insights/queries/ai-search-model";
import type { CompareAiDelta, CompareWindow } from "./compare-model";
import { compareAiGroupQuery } from "./compare-query";

type AiGroupRow = { tagId: string; after: boolean; clicks: number; impressions: number };

function groupDelta(rows: AiGroupRow[], tagId: string): CompareAiDelta {
  const before = rows.find((row) => row.tagId === tagId && !row.after);
  const after = rows.find((row) => row.tagId === tagId && row.after);
  const previousCtr = ctrOf(before?.clicks ?? 0, before?.impressions ?? 0);
  const currentCtr = ctrOf(after?.clicks ?? 0, after?.impressions ?? 0);
  return {
    clicks: (after?.clicks ?? 0) - (before?.clicks ?? 0),
    impressions: (after?.impressions ?? 0) - (before?.impressions ?? 0),
    ctrPoints:
      currentCtr === null || previousCtr === null ? null : (currentCtr - previousCtr) * 100,
  };
}

export async function readCompareAiDeltas(
  scope: Omit<Parameters<typeof compareAiGroupQuery>[0], "moment" | "property">,
  property: string,
  window: CompareWindow,
  counts: { changed: number; unchanged: number },
) {
  const start = window.before[0];
  const end = window.after.at(-1);
  if (!start || !end || start < GSC_GEN_AI_HISTORY_START) return null;
  const span = { start, end };
  const coverage = await readAiSearchCoveredDates(
    { projectId: scope.projectId, property, searchType: "web" },
    span,
  );
  if (!coversAiSearchWindow(coverage.pages, span)) return null;

  const rows = await prisma.$queryRaw<AiGroupRow[]>(
    compareAiGroupQuery({ ...scope, moment: dateFromKey(window.moment), property }),
  );
  return {
    changed: counts.changed > 0 ? groupDelta(rows, scope.changedTagId) : null,
    unchanged: counts.unchanged > 0 ? groupDelta(rows, scope.unchangedTagId) : null,
  };
}
