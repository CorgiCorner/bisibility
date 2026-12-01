import { WorkspaceShell } from "@/app/(regional)/app/(workspace)/workspace-shell";
import { ProjectChallengeVisit } from "@/components/challenge-report/ProjectChallengeVisit";
import { RankTrackerSearchDraftProvider } from "@/components/keywords/RankTrackerSearchDraft";
import { MarketContextProvider } from "@/components/markets/MarketContextProvider";
import { UsageDisplaySettingsProvider } from "@/components/metering/UsageDisplaySettingsProvider";
import { SchedulerUpgradeBanner } from "@/components/schedules/SchedulerUpgradeBanner";
import { renderProjectDataSourceExtension } from "@/components/settings/AccountDataSourceExtension";
import { readChallengeVisitTimeZone } from "@/lib/challenge-report/project-challenge-check-in";
import { readProjectUsageDisplaySettings } from "@/lib/project-usage-display/store";
import { getQueryActor, resolveProjectAccess } from "@/lib/queries/_auth";
import { listSchedulerUpgradeIssues } from "@/lib/queries/scheduler-upgrade";
import type { ReactNode } from "react";

type ProjectLayoutProps = {
  children: ReactNode;
  /**
   * The header context slot, resolved as a parallel route rather than fetched here. A layout is
   * rendered once for the whole project subtree, so anything read here is read on every project
   * route - including the ones where the slot shows nothing. `@context` is matched against the
   * URL instead, so the market list is read only where it can be displayed.
   */
  context: ReactNode;
  params: Promise<{ project: string }>;
};

export default async function ProjectLayout({
  children,
  context,
  params,
}: Readonly<ProjectLayoutProps>) {
  const { project } = await params;
  const access = await resolveProjectAccess(project);
  const actor = await getQueryActor();
  const shell = Promise.all([
    listSchedulerUpgradeIssues(access.publicId),
    // The visit hook mounts only for an open challenge window.
    readChallengeVisitTimeZone(actor.id, access.projectId).catch(() => null),
  ]).then(([upgradeIssues, challengeTimeZone]) => (
    <WorkspaceShell
      activeProjectId={access.projectId}
      context={context}
      projectRef={access.publicId}
    >
      {upgradeIssues.length > 0 ? (
        <SchedulerUpgradeBanner issues={upgradeIssues} projectId={access.publicId} />
      ) : null}
      {challengeTimeZone ? (
        <ProjectChallengeVisit
          key={`${access.publicId}:${challengeTimeZone}`}
          projectRef={access.publicId}
          timeZone={challengeTimeZone}
        />
      ) : null}
      {children}
    </WorkspaceShell>
  ));
  const [usageDisplay, content] = await Promise.all([
    readProjectUsageDisplaySettings(access.publicId, actor),
    renderProjectDataSourceExtension(shell, access.publicId),
  ]);

  return (
    // The project level, wrapping the SHELL and not just the page. The chrome - header, rail,
    // command palette - is where a market switcher belongs, and as a sibling of the provider it
    // could not read the context at all. A market route nests its own provider inside this one,
    // around the page body it renders.
    <MarketContextProvider market={null} projectRef={access.publicId}>
      <UsageDisplaySettingsProvider initial={usageDisplay} key={access.publicId}>
        <RankTrackerSearchDraftProvider>{content}</RankTrackerSearchDraftProvider>
      </UsageDisplaySettingsProvider>
    </MarketContextProvider>
  );
}
