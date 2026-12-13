import {
  loadAiSearchPageDetail,
  loadSearchInsightsBandList,
  loadSearchInsightsOverlapList,
  loadSearchInsightsQueryDetail,
} from "@/lib/actions/search-insights-drawers";
import { gscWebsiteProperty } from "@/lib/providers/analytics/gsc-property";
import { requireReadableProject } from "@/lib/queries/_auth";
import { AI_SEARCH_DEFAULT_PERIOD } from "@/lib/search-insights/queries/ai-search-model";
import { resolveSearchInsightsConnection } from "@/lib/search-insights/sync/credentials";
import type { ReactNode } from "react";
import { SearchInsightsDrawerHost } from "./SearchInsightsDrawerHost";

export async function SearchInsightsWebsiteDrawerScope({
  children,
  period = String(AI_SEARCH_DEFAULT_PERIOD),
  projectId,
}: Readonly<{ children: ReactNode; period?: string; projectId: string }>) {
  const { project } = await requireReadableProject(projectId);
  const connection = await resolveSearchInsightsConnection(project.id);
  const property = gscWebsiteProperty(connection?.property);
  if (!property) return children;

  return (
    <SearchInsightsDrawerHost
      key={`${project.publicId}:${property}:${period}`}
      canCreateKeyword={false}
      loadBandListAction={loadSearchInsightsBandList}
      loadOverlapListAction={loadSearchInsightsOverlapList}
      loadPageDetailAction={loadAiSearchPageDetail.bind(null, "web")}
      loadQueryDetailAction={loadSearchInsightsQueryDetail}
      period={period}
      projectId={project.publicId}
      property={property}
    >
      {children}
    </SearchInsightsDrawerHost>
  );
}
