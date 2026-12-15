import { CompetitorsMessagesBoundary } from "@/components/competitors/CompetitorsMessagesBoundary";
import { CompetitorsWorkspace } from "@/components/competitors/CompetitorsWorkspace";
import { PageContent } from "@/components/shell/PageContent";
import {
  addManualCompetitor,
  confirmSuggestedCompetitor,
  dismissCompetitorSuggestion,
  replaceCompetitorMarkets,
} from "@/lib/actions/competitor-set";
import { updateCompetitorDetails } from "@/lib/actions/competitor-set-edit";
import {
  addManagedCompetitor,
  discoverOrganicCompetitorsAction,
  readCachedOrganicCompetitorsAction,
  removeManagedCompetitor,
} from "@/lib/actions/competitors";
import { canProjectAction } from "@/lib/auth/capabilities";
import { addKeywords } from "@/lib/capacity/client-actions";
import { emptyCompetitorFilter } from "@/lib/competitors/competitor-market-model";
import { readCachedOrganicCompetitors } from "@/lib/competitors/discovery-market";
import { parseCompetitorScope } from "@/lib/competitors/scope-model";
import { defaultCompetitorTab, parseCompetitorTab } from "@/lib/competitors/workspace-navigation";
import { resolveProjectAccess } from "@/lib/queries/_auth";
import {
  getCompetitorDiscoveryData,
  getCompetitorSetForWorkspace,
} from "@/lib/queries/competitor-discovery";
import { loadCompetitorPersonalContext } from "@/lib/queries/competitor-personal-context";
import { getCompetitorsView } from "@/lib/queries/competitors";
import { getProjectMarkets } from "@/lib/queries/project-markets";
import { listWorkspaces } from "@/lib/queries/workspaces";
import { notFound } from "next/navigation";

type CompetitorsPageProps = {
  params: Promise<{ project: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function paramValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CompetitorsPage({
  params: routeParams,
  searchParams,
}: Readonly<CompetitorsPageProps>) {
  const { project } = await routeParams;
  const access = await resolveProjectAccess(project);
  const workspaces = await listWorkspaces();
  const active = workspaces.find((workspace) => workspace.id === access.publicId);

  if (!active) {
    notFound();
  }

  const search = await searchParams;
  const [context, projectMarkets] = await Promise.all([
    loadCompetitorPersonalContext(active.id, search ?? {}),
    getProjectMarkets(active.id),
  ]);
  const activeView = context.activeView;
  const urlScope = parseCompetitorScope({
    device: paramValue(search?.device),
    engine: paramValue(search?.engine),
    locationId: paramValue(search?.location),
  });
  const initialRival = paramValue(search?.rival) ?? null;
  const requestedScope = context.unavailable
    ? null
    : urlScope === undefined
      ? activeView?.config.scope
      : urlScope;
  const view = await getCompetitorsView(
    active.id,
    requestedScope,
    urlScope === undefined && !activeView?.config.scope ? initialRival : null,
  );
  const activeTab =
    parseCompetitorTab(paramValue(search?.tab)) ??
    defaultCompetitorTab(view.managedCompetitors.length);

  const discoveryLocationId = view.market?.locationId ?? view.markets[0]?.locationId;
  const discoveryDevice = view.market?.device ?? view.markets[0]?.device;
  const [discoveryData, competitorSet] = await Promise.all([
    activeTab === "discover"
      ? getCompetitorDiscoveryData(active.id, discoveryLocationId, discoveryDevice)
      : Promise.resolve(null),
    activeTab === "tracked" ? getCompetitorSetForWorkspace(active.id) : Promise.resolve(null),
  ]);
  const defaultDiscoveryScope = discoveryData?.context.defaultScope;
  const discoveredCompetitors =
    activeTab === "discover" && active.domain
      ? await readCachedOrganicCompetitors(
          defaultDiscoveryScope?.providerLocationCode
            ? {
                languageCode: defaultDiscoveryScope.languageCode,
                locationCode: defaultDiscoveryScope.providerLocationCode,
                projectId: active.id,
                target: active.domain,
              }
            : {
                locationId: discoveryLocationId,
                projectId: active.id,
                target: active.domain,
              },
        )
      : null;

  const canCreate = canProjectAction(active.role, "create", "competitor");
  const canCreateAlert = canProjectAction(active.role, "create", "alert_rule");
  const canDelete = canProjectAction(active.role, "delete", "competitor");
  const canUpdate = canProjectAction(active.role, "update", "competitor");
  const canDiscoverOrganic = canCreate || canProjectAction(active.role, "create", "project");

  return (
    <PageContent>
      <CompetitorsMessagesBoundary>
        <CompetitorsWorkspace
          activeTab={activeTab}
          activeViewId={activeView?.id ?? (context.unavailable ? context.requestedViewId : null)}
          addCompetitorAction={canCreate ? addManagedCompetitor : undefined}
          explicitViewParam={context.hasExplicitViewParam ? (context.requestedViewId ?? "") : null}
          addKeywordsAction={
            canProjectAction(active.role, "create", "keyword") ? addKeywords : undefined
          }
          addManualCompetitorAction={canCreate ? addManualCompetitor : undefined}
          canCreate={canCreate}
          canCreateAlert={canCreateAlert}
          canCreateSharedView={canProjectAction(active.role, "create", "saved_view")}
          canDelete={canDelete}
          canUpdate={canUpdate}
          competitorSet={competitorSet}
          confirmSuggestedAction={canCreate ? confirmSuggestedCompetitor : undefined}
          deletableSavedViewIds={[]}
          discoverCompetitorsAction={
            canDiscoverOrganic ? discoverOrganicCompetitorsAction : undefined
          }
          discoveryData={discoveryData}
          dismissSuggestionAction={canUpdate ? dismissCompetitorSuggestion : undefined}
          initialFilter={activeView?.config.filters ?? emptyCompetitorFilter}
          initialOutcome={paramValue(search?.outcome) ?? null}
          initialQuery={paramValue(search?.q) ?? null}
          initialRival={initialRival}
          personalViews={context.personal}
          projectDomain={active.domain}
          projectMarkets={projectMarkets}
          projectRef={access.publicId}
          readCachedCompetitorsAction={readCachedOrganicCompetitorsAction}
          removeCompetitorAction={canDelete ? removeManagedCompetitor : undefined}
          replaceMarketsAction={canUpdate ? replaceCompetitorMarkets : undefined}
          savedViews={[]}
          updateCompetitorAction={canUpdate ? updateCompetitorDetails : undefined}
          view={{ ...view, discoveredCompetitors }}
        />
      </CompetitorsMessagesBoundary>
    </PageContent>
  );
}
