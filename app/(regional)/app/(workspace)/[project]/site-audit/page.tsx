import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { PageContent } from "@/components/shell/PageContent";
import { SiteAuditWorkspace } from "@/components/site-audit/SiteAuditWorkspace";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { checkSiteAuditVitalsAction } from "@/lib/actions/page-vitals";
import {
  cancelSiteAuditAction,
  listActiveSiteAuditsAction,
  listSiteAuditIssuePagesAction,
  listSiteAuditPageSliceAction,
  readSiteAuditAction,
  readSiteAuditAllowanceAction,
  readSiteAuditIssueOverviewAction,
  readSiteAuditProgressAction,
  readSiteAuditRecheckAction,
  resumeSiteAuditAction,
  runSiteAuditAction,
  startSiteAuditRecheckAction,
} from "@/lib/actions/site-audit";
import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { parsePublicId } from "@/lib/db/public-id-resources";
import { isProjectReadOnly } from "@/lib/deployment/project-write-mode";
import { readDomainVerification, verificationResource } from "@/lib/domain-verification/service";
import { readCoreWebVitalsCard } from "@/lib/pagespeed/read";
import { gscInstallUrl } from "@/lib/providers/analytics/gsc-install-url";
import { requireReadableProject, resolveProjectAccess } from "@/lib/queries/_auth";
import { appPath } from "@/lib/routing/app-path";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { readSiteAuditAllowance } from "@/lib/site-audit/budget-extension";
import { type SiteAuditSeverity, siteAuditRule } from "@/lib/site-audit/issue-overview";
import {
  listSiteAudits,
  readSiteAudit,
  readSiteAuditHealthTrend,
  readSiteAuditScheduleMeta,
} from "@/lib/site-audit/service";
import { siteAuditWorkerAvailable } from "@/lib/site-audit/worker-config";

// A Core Web Vitals check can wait for the shared PageSpeed quota inside one server action.
export const maxDuration = 300;

export default async function SiteAuditPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ project: string }>;
  searchParams: Promise<{
    audit?: string | string[];
    issue?: string | string[];
    severity?: string | string[];
    tab?: string | string[];
  }>;
}>) {
  const { project: ref } = await params;
  const { audit, issue, severity, tab } = await searchParams;
  const reportId =
    typeof audit === "string" && parsePublicId(audit)?.prefix === "agr" ? audit : undefined;
  const parsedIssue = typeof issue === "string" ? siteAuditRule.safeParse(issue).data : undefined;
  const initialSeverity: "all" | SiteAuditSeverity | undefined =
    severity === "error" || severity === "warning" || severity === "info" || severity === "all"
      ? severity
      : undefined;
  const initialTab: "issues" | "pages" | "history" | undefined =
    tab === "issues" || tab === "pages" || tab === "history" ? tab : undefined;
  const runtime = await resolveRegionalDocumentLocale();
  const { publicId } = await resolveProjectAccess(ref);
  const { actor, project } = await requireReadableProject(publicId);
  const [history, workerEnabled] = await Promise.all([
    listSiteAudits(project.id),
    siteAuditWorkerAvailable(),
  ]);
  const role = getProjectRole(actor, project.id);
  const canRun =
    canProjectAction(role, "create", "project") &&
    !isProjectReadOnly(project.writeMode) &&
    trackedProjectDomain(project.domain) !== null;
  const [initial, allowance] = await Promise.all([
    (async () => {
      if (reportId) {
        const linked = await readSiteAudit(project.id, reportId);
        if (linked) return linked;
      }
      return history[0] ? readSiteAudit(project.id, history[0].id) : null;
    })(),
    workerEnabled && canRun ? readSiteAuditAllowance(project.id) : null,
  ]);
  const canVerify =
    allowance?.verification === "unverified" && canProjectAction(role, "manage", "project");
  const [verification, messages, vitals, overviewSchedule, healthTrend] = await Promise.all([
    canVerify ? readDomainVerification(project.id, actor) : undefined,
    loadCoreMessages(runtime.locale, [
      "shared",
      "projectSiteAudit",
      ...(canVerify ? ["projectSettingsGeneral" as const] : []),
    ]),
    readCoreWebVitalsCard({
      domain: project.domain ?? "",
      pages: initial?.result.pages ?? [],
      projectId: project.id,
    }),
    readSiteAuditScheduleMeta(project.id),
    readSiteAuditHealthTrend(project.id),
  ]);
  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <PageContent>
        <SiteAuditWorkspace
          key={reportId ?? publicId}
          domain={project.domain ?? ""}
          projectId={publicId}
          canRun={canRun}
          workerEnabled={workerEnabled}
          allowance={allowance}
          allowanceAction={readSiteAuditAllowanceAction}
          activeAuditsAction={listActiveSiteAuditsAction}
          schedule={overviewSchedule}
          healthTrend={healthTrend}
          initialIssue={parsedIssue}
          initialSeverity={initialSeverity}
          initialTab={initialTab}
          verification={
            verification === undefined
              ? undefined
              : {
                  initial: verificationResource(verification),
                  gscInstallHref: gscInstallUrl(publicId, appPath(publicId, "site-audit")),
                  providersHref: appPath(publicId, "providers"),
                }
          }
          initial={initial}
          history={history}
          runAction={runSiteAuditAction}
          readAction={readSiteAuditAction}
          progressAction={readSiteAuditProgressAction}
          issueActions={{
            overview: readSiteAuditIssueOverviewAction,
            pages: listSiteAuditIssuePagesAction,
            recheck: {
              read: readSiteAuditRecheckAction,
              start: workerEnabled && canRun ? startSiteAuditRecheckAction : undefined,
            },
          }}
          cancelAction={cancelSiteAuditAction}
          resumeAction={resumeSiteAuditAction}
          pagesAction={listSiteAuditPageSliceAction}
          vitals={{ checkAction: checkSiteAuditVitalsAction, model: vitals }}
        />
      </PageContent>
    </FeatureMessagesProvider>
  );
}
