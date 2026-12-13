import { AiVisibilitySources } from "@/components/ai-tracking/AiVisibilitySources";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { SearchInsightsWebsiteDrawerScope } from "@/components/search-insights/drawers/SearchInsightsWebsiteDrawerScope";
import { PageContent } from "@/components/shell/PageContent";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { getAiVisibilitySources } from "@/lib/actions/ai-sources";
import type { AiVisibilityQuery } from "@/lib/ai-tracking/ai-visibility-paths";

export async function AiVisibilitySourcesContent({
  project,
  query,
}: Readonly<{ project: string; query: AiVisibilityQuery }>) {
  const runtime = await resolveRegionalDocumentLocale();
  const [model, messages] = await Promise.all([
    getAiVisibilitySources(project, query),
    loadCoreMessages(runtime.locale, ["shared", "projectAiTracking", "projectSearchInsights"]),
  ]);
  const sources = <AiVisibilitySources model={model} projectId={project} />;
  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <PageContent variant="section">
        {model.searchConsoleConnected ? (
          <SearchInsightsWebsiteDrawerScope projectId={project}>
            {sources}
          </SearchInsightsWebsiteDrawerScope>
        ) : (
          sources
        )}
      </PageContent>
    </FeatureMessagesProvider>
  );
}
