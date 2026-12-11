"use client";

import { AppDrawer } from "@/components/ui/AppDrawer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { SiteAuditHistoryItem } from "./SiteAuditReportPanel";

export function SiteAuditStart({
  busy,
  canRun,
  domain,
  form,
  history,
  onOpenReport,
  reportId,
  open,
  setOpen,
}: Readonly<{
  busy: boolean;
  canRun: boolean;
  domain: string;
  form: ReactNode;
  history: SiteAuditHistoryItem[];
  onOpenReport: (id: string) => void;
  reportId?: string;
  open: boolean;
  setOpen: (open: boolean) => void;
}>) {
  const t = useTranslations("projectSiteAudit");
  const format = useFormatter();
  const description = t("description", { domain });
  const historyControl = history.length ? (
    <MenuSelect
      ariaLabel={t("history")}
      disabled={busy}
      options={history.map(({ id, createdAt }) => ({
        value: id,
        label: format.dateTime(new Date(createdAt), { dateStyle: "medium", timeStyle: "short" }),
      }))}
      value={reportId ?? ""}
      selectedContent={reportId ? undefined : () => t("history")}
      onChange={(id) => id !== reportId && onOpenReport(id)}
      size="input"
      triggerClassName="sm:w-72"
    />
  ) : null;
  if (!reportId)
    return (
      <Card className="grid gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid max-w-xl gap-1">
            <h2 className="m-0 text-base font-semibold tracking-[-0.01em] text-fg">
              {t("findings.newAudit")}
            </h2>
            <p className="m-0 text-ui-body text-fg-muted">{description}</p>
          </div>
          {historyControl}
        </div>
        <div className="max-w-xl">
          {form}
          {!canRun ? (
            <p className="mb-0 mt-3 text-ui-caption text-fg-muted">{t("readOnly")}</p>
          ) : null}
        </div>
      </Card>
    );
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      {historyControl}
      <Button
        disabled={!canRun || busy}
        size="input"
        variant="secondary"
        startIcon={<PlusIcon size={16} weight="regular" />}
        onClick={() => setOpen(true)}
      >
        {t("findings.newAudit")}
      </Button>
      <AppDrawer
        open={open}
        onClose={() => setOpen(false)}
        title={t("findings.newAudit")}
        description={description}
      >
        {form}
      </AppDrawer>
    </div>
  );
}
