import { loadRankTrackerCostContext } from "@/components/keywords/rank-tracker-cost-context";
import { SavedKeywordsWorkspace } from "@/components/keywords/saved/SavedKeywordsWorkspace";
import { RankTrackerFeatureBoundary } from "@/components/rank-tracker/RankTrackerFeatureBoundary";
import { PageContent } from "@/components/shell/PageContent";
import { removeSavedKeywords, saveKeywords } from "@/lib/actions/saved-keyword";
import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { addKeywords } from "@/lib/capacity/client-actions";
import { requireReadableProject } from "@/lib/queries/_auth";
import { getKeywordCount, getKeywordDefaultMarket } from "@/lib/queries/keywords";
import { getProjectMarkets } from "@/lib/queries/project-markets";
import { listSavedKeywords } from "@/lib/queries/saved-keywords";

export async function SavedTab({ projectRef }: Readonly<{ projectRef: string }>) {
  const savedKeywords = listSavedKeywords(projectRef);
  const [saved, trackedCount, readable, keywordDefaults, projectMarkets, costContext] =
    await Promise.all([
      savedKeywords,
      getKeywordCount(projectRef),
      requireReadableProject(projectRef),
      getKeywordDefaultMarket(projectRef),
      getProjectMarkets(projectRef, { includeRankStats: false }),
      savedKeywords.then(({ total }) =>
        total > 0 ? loadRankTrackerCostContext(projectRef) : undefined,
      ),
    ]);
  const role = getProjectRole(readable.actor, readable.project.id);
  return (
    <PageContent>
      <RankTrackerFeatureBoundary>
        <SavedKeywordsWorkspace
          addKeywordsAction={addKeywords}
          canCreateKeyword={canProjectAction(role, "create", "keyword")}
          canDeleteKeyword={canProjectAction(role, "delete", "keyword")}
          costContext={costContext}
          defaultDevice={keywordDefaults.device}
          defaultMarket={keywordDefaults}
          initialSavedCount={saved.total}
          projectId={readable.project.publicId}
          projectMarkets={projectMarkets}
          removeSavedKeywordsAction={removeSavedKeywords}
          rows={saved.rows}
          saveKeywordsAction={saveKeywords}
          trackedCount={trackedCount}
        />
      </RankTrackerFeatureBoundary>
    </PageContent>
  );
}
