import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { IntegrationUsagePanel } from "@/components/integrations/IntegrationUsagePanel";
import { withAiBillingConnections } from "@/components/integrations/provider-billing-connections";
import { PageContent } from "@/components/shell/PageContent";
import { UsageCosts } from "@/components/usage/UsageCosts";
import { usageBlocks, usagePageClassName } from "@/components/usage/usage-page-layout";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import {
  createCostItemAction,
  deleteCostItemAction,
  endCostItemAction,
  updateCostItemAction,
} from "@/lib/actions/cost-items";
import { assistantConfig } from "@/lib/assistant/config";
import { readUsageCosts } from "@/lib/cost-items/read";
import { deploymentMode } from "@/lib/deployment/deployment";
import { getProjectMeteringUsage } from "@/lib/metering/user-data";
import { getQueryActor, resolveProjectAccess } from "@/lib/queries/_auth";
import { listProjectBillingConnections } from "@/lib/queries/project-billing-connections";

export default async function UsagePage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ project: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}>) {
  const [{ project }, runtime] = await Promise.all([params, resolveRegionalDocumentLocale()]);
  const { publicId } = await resolveProjectAccess(project);
  const [metering, catalogConnections, messages, costs, query, assistant] = await Promise.all([
    getProjectMeteringUsage(publicId),
    listProjectBillingConnections(publicId),
    loadCoreMessages(runtime.locale, ["shared", "projectIntegrations", "projectUsageCosts"]),
    readUsageCosts(publicId),
    searchParams,
    getQueryActor().then((actor) => assistantConfig(publicId, actor.id)),
  ]);
  const connections = withAiBillingConnections(catalogConnections, assistant);
  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <PageContent className={usagePageClassName} data-usage-blocks={usageBlocks.join(" ")}>
        <UsageCosts
          createItem={createCostItemAction}
          deleteItem={deleteCostItemAction}
          endItem={endCostItemAction}
          initialAddOpen={query?.add === "1"}
          updateItem={updateCostItemAction}
          view={costs}
        >
          <IntegrationUsagePanel
            projectRef={publicId}
            editBudget={query?.budget === "edit"}
            metering={metering}
            connections={
              deploymentMode() === "self-host"
                ? connections.filter((row) => row.credentialSource !== "hosted")
                : connections
            }
          />
        </UsageCosts>
      </PageContent>
    </FeatureMessagesProvider>
  );
}
