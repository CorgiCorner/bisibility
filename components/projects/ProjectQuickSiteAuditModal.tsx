"use client";

import { SiteAuditForm } from "@/components/site-audit/SiteAuditForm";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import {
  type QuickSiteAuditContext,
  readQuickSiteAuditContextAction,
} from "@/lib/actions/project-quick-check";
import { listActiveSiteAuditsAction, runSiteAuditAction } from "@/lib/actions/site-audit";
import { capacityActionClient } from "@/lib/capacity/action";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { appPath } from "@/lib/routing/app-path";
import type { SiteAuditInput } from "@/lib/site-audit/schema";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

function isCapacityDenial(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "plan_limit_reached" || error.code === "subscription_required")
  );
}

export type ProjectQuickSiteAuditModalProps = {
  onClose: () => void;
  open: boolean;
  project: ProjectOverviewItem | null;
};

export function ProjectQuickSiteAuditModal({
  onClose,
  open,
  project,
}: Readonly<ProjectQuickSiteAuditModalProps>) {
  const qt = useTranslations("shell.projectsOverview.quickCheck");
  const actionsT = useTranslations("shell.projectsOverview.actions");
  const preflightT = useTranslations("shared.rankPreflight");
  const siteAuditT = useTranslations("projectSiteAudit");
  const router = useRouter();
  const [state, setState] = useState<{
    context: QuickSiteAuditContext;
    projectId: string;
  } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const projectId = project?.publicId ?? null;
  const activeContext = open && projectId && state?.projectId === projectId ? state.context : null;
  const hasError = open && projectId !== null && failedFor === projectId && !activeContext;

  const loadContext = useCallback((id: string, isCurrent: () => boolean) => {
    setFailedFor(null);
    setRunError(null);
    void readQuickSiteAuditContextAction({ projectId: id })
      .then((context) => {
        if (isCurrent()) {
          setFailedFor(null);
          setState({ context, projectId: id });
        }
      })
      .catch(() => {
        if (isCurrent()) {
          setState(null);
          setFailedFor(id);
        }
      });
  }, []);

  useEffect(() => {
    if (!open || !projectId) {
      setState(null);
      setFailedFor(null);
      setRunError(null);
      return;
    }
    let active = true;
    loadContext(projectId, () => active);
    return () => {
      active = false;
    };
  }, [loadContext, open, projectId]);

  async function handleRun(input: SiteAuditInput) {
    if (!project) return;
    setSubmitting(true);
    setRunError(null);
    try {
      const saved = await capacityActionClient(runSiteAuditAction)({
        ...input,
        projectId: project.publicId,
      });
      onClose();
      router.push(
        `${appPath(project.publicId, "site-audit")}?audit=${encodeURIComponent(saved.id)}`,
      );
      router.refresh();
    } catch (error) {
      if (!isCapacityDenial(error)) setRunError(siteAuditT("errorRun"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      description={
        project ? `${project.name}${project.domain ? ` · ${project.domain}` : ""}` : undefined
      }
      headerDivider
      onClose={onClose}
      open={open && project !== null}
      size="lg"
      title={qt("siteAuditTitle")}
    >
      {hasError && project ? (
        <div className="grid gap-3">
          <p className="m-0 text-sm text-red-text" role="alert">
            {qt("contextLoadError")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (projectId) loadContext(projectId, () => true);
              }}
              size="sm"
              variant="secondary"
            >
              {preflightT("refreshEstimate")}
            </Button>
            <Button
              href={appPath(project.publicId, "site-audit")}
              onClick={onClose}
              size="sm"
              variant="outline"
            >
              {actionsT("open")}
            </Button>
          </div>
        </div>
      ) : activeContext && project ? (
        <div className="grid min-w-0 gap-3">
          <p className="m-0 text-ui-body text-fg-muted">
            {siteAuditT("description", { domain: activeContext.domain })}
          </p>
          <SiteAuditForm
            allowance={activeContext.allowance}
            busy={submitting}
            canRun={activeContext.canRun}
            maxPages={activeContext.maxPages}
            readActiveAudits={() => listActiveSiteAuditsAction({ projectId: project.publicId })}
            run={handleRun}
            verification={
              activeContext.verification
                ? {
                    initial: activeContext.verification,
                    onVerified: () => loadContext(project.publicId, () => true),
                    projectId: project.publicId,
                  }
                : undefined
            }
            workerEnabled={activeContext.workerEnabled}
          />
          {!activeContext.canRun ? (
            <p className="m-0 text-ui-caption text-fg-muted">{siteAuditT("readOnly")}</p>
          ) : null}
          {runError ? (
            <p className="m-0 text-sm text-red-text" role="alert">
              {runError}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      )}
    </Modal>
  );
}
