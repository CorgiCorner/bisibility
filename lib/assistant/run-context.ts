import "server-only";

import { AI_SEARCH_DEFAULT_PERIOD } from "@/lib/search-insights/queries/ai-search-model";
import { readProjectAiSearchSummary } from "@/lib/search-insights/queries/ai-search-summary";
import { assistantRunHistory } from "./run-history";

export async function assistantRunContext(
  projectId: string,
  input: {
    run: { id: string; conversationId: string };
    principal: { userId: string };
    retry: boolean;
    userText: string;
  },
) {
  const [aiSearch, loaded] = await Promise.all([
    readProjectAiSearchSummary(projectId, AI_SEARCH_DEFAULT_PERIOD).catch(() => null),
    assistantRunHistory(
      input.run.conversationId,
      input.run.id,
      input.principal.userId,
      input.retry ? input.userText : undefined,
    ),
  ]);
  return { aiSearch: aiSearch?.status === "ready" ? aiSearch.summary : null, loaded };
}
