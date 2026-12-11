import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { ProjectsOverviewClient } from "@/components/projects/ProjectsOverviewClient";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { appExtensions } from "@/lib/app-extensions";
import { readDemoConfig } from "@/lib/demo/config";
import { isCloud } from "@/lib/deployment/deployment";
import { optionalShellRead } from "@/lib/queries/optional-shell-read";
import { readActorReachedProjectLimit } from "@/lib/queries/project-limit";
import { listProjectsOverview } from "@/lib/queries/projects-overview";

export default async function ProjectsPage() {
  const isDemo = readDemoConfig().kind !== "disabled";
  const canCreate = !isDemo;
  const [projects, reachedLimit, runtime] = await Promise.all([
    listProjectsOverview(),
    canCreate ? optionalShellRead(readActorReachedProjectLimit(), "project_limit") : null,
    resolveRegionalDocumentLocale(),
  ]);
  const messages = await loadCoreMessages(runtime.locale, [
    "shared",
    "shell",
    "projectSettingsGeneral",
    "projectSiteAudit",
    "projectDomainOverview",
    "projectBacklinks",
    "projectResearch",
  ]);
  const projectLimit =
    reachedLimit === null
      ? null
      : { canContactSupport: appExtensions.supportAvailable(), limit: reachedLimit };

  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <ProjectsOverviewClient
        canCreateProject={canCreate}
        isCloud={isCloud}
        projectLimit={projectLimit}
        projects={projects}
      />
    </FeatureMessagesProvider>
  );
}
