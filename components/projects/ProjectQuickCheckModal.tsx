"use client";

import { ProjectQuickBacklinksModal } from "@/components/projects/ProjectQuickBacklinksModal";
import { ProjectQuickDomainOverviewModal } from "@/components/projects/ProjectQuickDomainOverviewModal";
import { ProjectQuickSiteAuditModal } from "@/components/projects/ProjectQuickSiteAuditModal";
import { PreflightDialog } from "@/components/rank-runs/PreflightDialog";
import {
  cancelOverlappingRunFromApp,
  previewRankCheckRunFromApp,
  RankRunPreviewError,
} from "@/components/rank-runs/useRunPreflight";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { launchRankCheckRunAction } from "@/lib/actions/rank-check-run-launch";
import type { PreviewRankCheckRunActionInput } from "@/lib/actions/rank-check-run-preview-result";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import type { RankCheckRunPreview } from "@/lib/rank-check/runs/preview";
import { appPath } from "@/lib/routing/app-path";
import { projectRunsPath } from "@/lib/routing/project-runs-path";
import { DEFAULT_SERP_DEPTH } from "@/lib/serp/constants";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

export type QuickCheckKind = "rank_check" | "site_audit" | "domain_overview" | "backlinks";

export type ProjectQuickCheckModalProps = {
  kind: QuickCheckKind | null;
  onClose: () => void;
  project: ProjectOverviewItem | null;
};

type PreviewFailure = {
  code: string | null;
  detailCode: string | null;
  projectId: string;
};

function readPreviewFailure(error: unknown, projectId: string): PreviewFailure {
  if (error instanceof RankRunPreviewError) {
    return { code: error.code, detailCode: error.detailCode, projectId };
  }
  return { code: null, detailCode: null, projectId };
}

function previewErrorMessage(
  failure: PreviewFailure,
  t: ReturnType<typeof useTranslations<"shell.projectsOverview.quickCheck">>,
  preflightT: ReturnType<typeof useTranslations<"shared.rankPreflight">>,
) {
  if (failure.code === "sample_project") return t("sampleProjectNotice");
  if (failure.code === "activation_required") return t("activationRequiredError");
  if (failure.code === "subscription_required") return t("subscriptionRequiredError");
  if (failure.code === "provider_unavailable" || failure.detailCode === "payment_unavailable") {
    return t("paymentUnavailableError");
  }
  return preflightT("couldNotLoad");
}

function ProjectQuickRankCheckModal({
  onClose,
  open,
  project,
}: Readonly<{
  onClose: () => void;
  open: boolean;
  project: ProjectOverviewItem | null;
}>) {
  const t = useTranslations("shell.projectsOverview.quickCheck");
  const actionsT = useTranslations("shell.projectsOverview.actions");
  const preflightT = useTranslations("shared.rankPreflight");
  const router = useRouter();
  const [preflight, setPreflight] = useState<{
    preview: RankCheckRunPreview;
    projectId: string;
  } | null>(null);
  const [failed, setFailed] = useState<PreviewFailure | null>(null);

  const projectId = project?.publicId ?? null;
  const blockedLocally = Boolean(project && (project.isSample || project.tracked.total === 0));
  const activePreflight =
    open && projectId && !blockedLocally && preflight?.projectId === projectId
      ? preflight.preview
      : null;
  const activeFailure = open && projectId && failed?.projectId === projectId ? failed : null;

  const loadPreview = useCallback((id: string, isCurrent: () => boolean) => {
    setFailed(null);
    void previewRankCheckRunFromApp({
      depth: DEFAULT_SERP_DEPTH,
      projectId: id as PreviewRankCheckRunActionInput["projectId"],
      spec: { kind: "all", v: 1 },
    })
      .then((preview) => {
        if (isCurrent()) {
          setFailed(null);
          setPreflight({ preview, projectId: id });
        }
      })
      .catch((error: unknown) => {
        if (isCurrent()) {
          setPreflight(null);
          setFailed(readPreviewFailure(error, id));
        }
      });
  }, []);

  useEffect(() => {
    if (!open || !projectId || blockedLocally) {
      setPreflight(null);
      setFailed(null);
      return;
    }
    let active = true;
    loadPreview(projectId, () => active);
    return () => {
      active = false;
    };
  }, [blockedLocally, loadPreview, open, projectId]);

  if (activePreflight && project) {
    return (
      <PreflightDialog
        budgetHref={`/app/${project.publicId}/usage?budget=edit`}
        cancelRunAction={cancelOverlappingRunFromApp}
        duplicateRunHref={projectRunsPath(project.publicId)}
        initialDepth={DEFAULT_SERP_DEPTH}
        initialPreview={activePreflight}
        integrationsHref={`/app/${project.publicId}/providers`}
        launchAction={launchRankCheckRunAction}
        onClose={() => {
          setPreflight(null);
          onClose();
        }}
        onStarted={() => {
          setPreflight(null);
          onClose();
          router.refresh();
        }}
        open
        previewAction={previewRankCheckRunFromApp}
        projectId={project.publicId as PreviewRankCheckRunActionInput["projectId"]}
        providers={[]}
        scope={(preview) => ({
          description: preflightT("scopeDescription"),
          equation: preflightT("runCounts", {
            keywords: preview.keywordCount,
            targets: preview.targetCount,
          }),
          startLabel: preflightT("startRun"),
          subtitle: preflightT("scopeSubtitle"),
          title: t("allKeywordsTitle", { count: String(preview.keywordCount) }),
        })}
        spec={{ kind: "all", v: 1 }}
      />
    );
  }

  const showProvidersCta =
    activeFailure?.code === "provider_unavailable" ||
    activeFailure?.detailCode === "payment_unavailable";

  return (
    <Modal
      headerDivider
      onClose={onClose}
      open={open && project !== null}
      size="md"
      title={t("rankCheckTitle")}
    >
      {project && (project.isSample || project.tracked.total === 0) ? (
        <div className="grid gap-3">
          <p className="m-0 text-sm text-fg-muted">
            {project.isSample ? t("sampleProjectNotice") : t("rankCheckEmpty")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              href={appPath(project.publicId, "rank-tracker")}
              onClick={onClose}
              size="sm"
              variant="outline"
            >
              {actionsT("openRankTracker")}
            </Button>
          </div>
        </div>
      ) : activeFailure && project ? (
        <div className="grid gap-3">
          <p className="m-0 text-sm text-red-text" role="alert">
            {previewErrorMessage(activeFailure, t, preflightT)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (projectId) loadPreview(projectId, () => true);
              }}
              size="sm"
              variant="secondary"
            >
              {preflightT("refreshEstimate")}
            </Button>
            {showProvidersCta ? (
              <Button
                href={appPath(project.publicId, "providers")}
                onClick={onClose}
                size="sm"
                variant="outline"
              >
                {preflightT("openIntegrations")}
              </Button>
            ) : null}
            <Button
              href={appPath(project.publicId, "rank-tracker")}
              onClick={onClose}
              size="sm"
              variant="outline"
            >
              {actionsT("openRankTracker")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      )}
    </Modal>
  );
}

export function ProjectQuickCheckModal({
  kind,
  onClose,
  project,
}: Readonly<ProjectQuickCheckModalProps>) {
  if (kind === "site_audit") {
    return <ProjectQuickSiteAuditModal onClose={onClose} open project={project} />;
  }
  if (kind === "domain_overview") {
    return <ProjectQuickDomainOverviewModal onClose={onClose} open project={project} />;
  }
  if (kind === "backlinks") {
    return <ProjectQuickBacklinksModal onClose={onClose} open project={project} />;
  }
  return (
    <ProjectQuickRankCheckModal onClose={onClose} open={kind === "rank_check"} project={project} />
  );
}
