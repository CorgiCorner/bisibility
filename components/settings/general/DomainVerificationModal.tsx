"use client";

import { DomainVerificationCard } from "@/components/settings/general/DomainVerificationCard";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { readProjectDomainVerification } from "@/lib/actions/domain-verification";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type LoadedVerification = Awaited<ReturnType<typeof readProjectDomainVerification>>;

export type DomainVerificationModalProps = {
  domain?: string | null;
  onClose: () => void;
  onVerified?: () => void;
  open: boolean;
  projectId: string | null;
  projectName?: string | null;
  returnPath?: string;
};

export function DomainVerificationModal({
  domain,
  onClose,
  onVerified,
  open,
  projectId,
  projectName,
  returnPath,
}: Readonly<DomainVerificationModalProps>) {
  const t = useTranslations("projectSettingsGeneral.domainVerification");
  const [loadedFor, setLoadedFor] = useState<{
    data: LoadedVerification;
    projectId: string;
  } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !projectId) return;
    let active = true;
    void readProjectDomainVerification({ projectId, returnPath })
      .then((data) => {
        if (active) {
          setFailedFor(null);
          setLoadedFor({ data, projectId });
        }
      })
      .catch(() => {
        if (active) {
          setLoadedFor(null);
          setFailedFor(projectId);
        }
      });
    return () => {
      active = false;
    };
  }, [open, projectId, returnPath]);

  const data = open && projectId && loadedFor?.projectId === projectId ? loadedFor.data : null;
  const hasError = open && projectId !== null && failedFor === projectId && !data;

  return (
    <Modal headerDivider onClose={onClose} open={open} size="md" title={t("title")}>
      {hasError ? (
        <p className="m-0 text-sm text-red-text" role="alert">
          {t("error")}
        </p>
      ) : data && projectId ? (
        <DomainVerificationCard
          key={projectId}
          canEdit={data.canEdit}
          domainConnectReturnPath={returnPath}
          embedded
          gscInstallHref={data.gscInstallHref}
          headerDescription={t("description")}
          headerTitle={domain || projectName || undefined}
          initial={data.verification}
          onVerified={() => {
            onVerified?.();
            onClose();
          }}
          projectId={projectId}
          providersHref={data.providersHref}
        />
      ) : (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      )}
    </Modal>
  );
}
