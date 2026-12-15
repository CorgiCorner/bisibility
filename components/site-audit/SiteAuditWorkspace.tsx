"use client";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { type CapacityFailure, capacityActionClient } from "@/lib/capacity/action";
import type { verificationResource } from "@/lib/domain-verification/service";
import type { CoreWebVitalsCardModel, PageVitalsActionResult } from "@/lib/pagespeed/view";
import type { ActiveSiteAudit, SiteAuditAllowance } from "@/lib/site-audit/allowance";
import type { SavedSiteAudit, SiteAuditInput } from "@/lib/site-audit/schema";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CoreWebVitalsCard } from "./CoreWebVitalsCard";
import { SiteAuditForm } from "./SiteAuditForm";
import { SiteAuditHealthStrip } from "./SiteAuditHealthStrip";
import type { SiteAuditIssueActions } from "./SiteAuditIssues";
import { SiteAuditResultsLoading } from "./SiteAuditLoading";
import { SiteAuditMetaBar, type SiteAuditScheduleMeta } from "./SiteAuditMetaBar";
import { SiteAuditPages, type SiteAuditPagesAction } from "./SiteAuditPages";
import { SiteAuditReportPanel } from "./SiteAuditReportPanel";
import { SiteAuditRunStatus } from "./SiteAuditRunStatus";
import { SiteAuditStart } from "./SiteAuditStart";
import { useSiteAuditProgress } from "./useSiteAuditProgress";
export type SiteAuditWorkspaceProps = {
  domain: string;
  projectId: string;
  canRun: boolean;
  workerEnabled?: boolean;
  maxPages?: number;
  allowance?: SiteAuditAllowance | null;
  allowanceAction?: (input: { projectId: string }) => Promise<SiteAuditAllowance | null>;
  activeAuditsAction?: (input: { projectId: string }) => Promise<ActiveSiteAudit[]>;
  verification?: { initial: ReturnType<typeof verificationResource> };
  initial: SavedSiteAudit | null;
  history: { id: string; title: string; createdAt: string }[];
  runAction: (
    input: SiteAuditInput & { projectId: string },
  ) => Promise<SavedSiteAudit | CapacityFailure>;
  readAction: (input: { projectId: string; reportId: string }) => Promise<SavedSiteAudit | null>;
  progressAction?: (input: {
    projectId: string;
    reportId: string;
  }) => Promise<NonNullable<SavedSiteAudit["run"]> | null>;
  issueActions?: SiteAuditIssueActions;
  cancelAction?: (input: { projectId: string; reportId: string }) => Promise<unknown>;
  resumeAction?: (input: { projectId: string; reportId: string }) => Promise<unknown>;
  pagesAction?: SiteAuditPagesAction;
  schedule?: SiteAuditScheduleMeta | null;
  vitals?: {
    checkAction: (input: { projectId: string }) => Promise<PageVitalsActionResult>;
    model: CoreWebVitalsCardModel;
  };
};
export function SiteAuditWorkspace(props: Readonly<SiteAuditWorkspaceProps>) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Workspace {...props} />
    </QueryClientProvider>
  );
}
function Workspace({
  domain,
  projectId,
  canRun,
  workerEnabled = false,
  maxPages = 15,
  allowance: initialAllowance,
  allowanceAction,
  activeAuditsAction,
  verification,
  initial,
  history,
  runAction,
  readAction,
  progressAction,
  issueActions,
  cancelAction,
  resumeAction,
  pagesAction,
  schedule,
  vitals,
}: Readonly<SiteAuditWorkspaceProps>) {
  const t = useTranslations("projectSiteAudit");
  const router = useRouter();
  const allowanceQuery = useQuery({
    queryKey: ["site-audit-allowance", projectId, domain],
    queryFn: () => allowanceAction?.({ projectId }) ?? null,
    initialData: initialAllowance,
    enabled: Boolean(allowanceAction && initialAllowance),
    staleTime: 20_000,
    refetchOnWindowFocus: "always",
  });
  const allowance = allowanceQuery.data;
  const [error, setError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [changingRun, setChangingRun] = useState(false);
  const { saved, setSaved, cancelPending, refresh } = useSiteAuditProgress({
    projectId,
    initial,
    readAction,
    progressAction,
    paused: changingRun,
  });
  const active = ["queued", "running"].includes(saved?.run?.state ?? "");
  const [isSubmitting, setSubmitting] = useState(false);
  const [newAuditOpen, setNewAuditOpen] = useState(false);
  async function run(input: SiteAuditInput) {
    setSubmitting(true);
    setError(null);
    try {
      setSaved(await capacityActionClient(runAction)({ ...input, projectId }));
      setNewAuditOpen(false);
      if (allowanceAction && initialAllowance) void allowanceQuery.refetch();
      router.refresh();
    } catch (error) {
      if (!isCapacityDenial(error)) setError(t("errorRun"));
    } finally {
      setSubmitting(false);
    }
  }
  async function open(reportId: string) {
    setLoadingHistory(true);
    setError(null);
    try {
      const report = await readAction({ projectId, reportId });
      if (!report) throw new Error(t("errorLoad"));
      setSaved(report);
    } catch {
      setError(t("errorLoad"));
    } finally {
      setLoadingHistory(false);
    }
  }
  async function changeRun(action: NonNullable<typeof cancelAction>) {
    if (!saved) return;
    const reportId = saved.id;
    setChangingRun(true);
    setError(null);
    try {
      await cancelPending();
      await capacityActionClient(action)({ projectId, reportId });
      const report = await refresh();
      if (!report) throw new Error("Missing audit.");
      setSaved(report);
      if (allowanceAction && initialAllowance) void allowanceQuery.refetch();
    } catch (error) {
      if (!isCapacityDenial(error)) setError(t("errorRun"));
    } finally {
      setChangingRun(false);
    }
  }
  const busy = loadingHistory || changingRun;
  const form = (
    <SiteAuditForm
      maxPages={allowance?.maxPages ?? maxPages}
      canRun={canRun}
      busy={busy}
      workerEnabled={workerEnabled}
      run={run}
      allowance={allowance}
      readActiveAudits={activeAuditsAction ? () => activeAuditsAction({ projectId }) : undefined}
      verification={
        verification
          ? { ...verification, projectId, onVerified: () => void allowanceQuery.refetch() }
          : undefined
      }
    />
  );
  const reportHistory =
    saved && !history.some(({ id }) => id === saved.id)
      ? [{ id: saved.id, title: t("heading"), createdAt: saved.createdAt }, ...history]
      : history;
  return (
    <section className="grid min-w-0 gap-4" aria-label={t("heading")}>
      <SiteAuditStart
        busy={busy || isSubmitting}
        canRun={canRun}
        domain={domain}
        form={
          newAuditOpen && error ? (
            <>
              {form}
              <p className="m-0 mt-3 text-ui-caption text-red-text" role="alert">
                {error}
              </p>
            </>
          ) : (
            form
          )
        }
        history={reportHistory}
        onOpenReport={(id) => void open(id)}
        reportId={saved?.id}
        open={newAuditOpen}
        setOpen={setNewAuditOpen}
      />
      {error && !newAuditOpen ? (
        <Card className="text-[13px] text-red-text" role="alert">
          {error}
        </Card>
      ) : null}
      {saved?.run ? (
        <SiteAuditRunStatus
          busy={changingRun}
          projectId={projectId}
          run={saved.run}
          cancel={canRun && active && cancelAction ? () => void changeRun(cancelAction) : undefined}
          resume={
            canRun &&
            !active &&
            workerEnabled &&
            saved.run.state !== "complete" &&
            saved.run.stopReason !== "discovery_limit" &&
            !saved.run.resumeExpired &&
            resumeAction
              ? () => void changeRun(resumeAction)
              : undefined
          }
        />
      ) : null}
      {isSubmitting || loadingHistory ? (
        <SiteAuditResultsLoading
          label={isSubmitting ? t("loadingRun") : t("loadingHistory")}
          rows={saved?.result.pages.length}
        />
      ) : saved ? (
        <>
          <SiteAuditMetaBar
            allowanceMaxPages={allowance?.maxPages ?? maxPages}
            cached={saved.cached}
            createdAt={saved.createdAt}
            maxPages={saved.result.limits.maxPages}
            projectId={projectId}
            schedule={schedule}
            target={saved.result.target}
          />
          <SiteAuditHealthStrip
            partial={saved.result.state === "partial"}
            summary={saved.result.summary}
          />
          <SiteAuditReportPanel
            active={active}
            busy={busy}
            domain={domain}
            history={reportHistory}
            issueActions={issueActions}
            onOpen={(id) => void open(id)}
            projectId={projectId}
            report={saved}
            pages={
              saved.result.detailsExpiredAt ? null : (
                <SiteAuditPages
                  key={saved.id}
                  active={active}
                  domain={domain}
                  report={saved}
                  projectId={projectId}
                  loadPages={pagesAction}
                />
              )
            }
          />
        </>
      ) : (
        <EmptyState
          icon={<MagnifyingGlassIcon size={24} weight="regular" />}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          bullets={[t("bullets.0"), t("bullets.1"), t("bullets.2")]}
        />
      )}
      {vitals ? (
        <CoreWebVitalsCard
          canCheck={canRun}
          checkAction={vitals.checkAction}
          model={vitals.model}
          projectId={projectId}
        />
      ) : null}
    </section>
  );
}

function isCapacityDenial(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "plan_limit_reached" || error.code === "subscription_required")
  );
}
