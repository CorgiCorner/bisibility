"use client";

import { PageContent } from "@/components/shell/PageContent";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonBar } from "@/components/ui/LoadingSkeleton";
import { LoadingStatus } from "@/components/ui/LoadingStatus";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

function Field({
  label,
  children,
  wide = false,
  multiline = false,
  hint,
}: Readonly<{
  label: string;
  children?: ReactNode;
  wide?: boolean;
  multiline?: boolean;
  hint?: string;
}>) {
  return (
    <div className={`grid gap-2 text-ui-body ${wide ? "sm:col-span-2" : ""}`}>
      <span>{label}</span>
      {children ?? <SkeletonBar className={`${multiline ? "min-h-[122px]" : "h-10"} w-full`} />}
      {hint && <span className="text-ui-caption text-fg-muted">{hint}</span>}
    </div>
  );
}

export function AiResearchPageLoading() {
  const t = useTranslations("projectAiResearch");
  return (
    <PageContent variant="section">
      <LoadingStatus />
      <div aria-busy="true" className="min-w-0">
        <div aria-hidden="true" className="grid min-w-0 gap-5">
          <p className="m-0 max-w-3xl text-ui-body leading-relaxed text-fg-muted">
            {t("promptDescription")}
          </p>
          <Card>
            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("brand")} />
                <Field label={t("domain")} />
                <Field label={t("aiEngines")} wide />
                <Field label={t("prompt")} wide multiline />
                <Field label={t("responseLanguage")} hint={t("responseLanguageHint")} />
                <div className="flex items-start gap-2.5 sm:col-span-2">
                  <SkeletonBar className="mt-0.5 size-4 shrink-0" />
                  <div className="grid gap-1">
                    <span className="text-ui-body">{t("webSearch")}</span>
                    <span className="text-ui-caption text-fg-muted">
                      {t("engineWebSearchHint")}
                    </span>
                  </div>
                </div>
                <div className="text-ui-body sm:col-span-2">{t("advanced")}</div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <SkeletonBar className="h-10 w-32" />
                <SkeletonBar className="h-10 w-36" />
                <span className="text-ui-caption text-fg-muted">{t("cacheHint")}</span>
              </div>
              <p className="m-0 text-ui-caption text-fg-muted">{t("estimateRequired")}</p>
            </div>
          </Card>
          <EmptyState title={t("promptEmpty")} description={t("emptyDescription")} />
          <Card>
            <h2 className="text-ui-body font-semibold">{t("recentReports")}</h2>
            <SkeletonBar className="mt-2 h-[1lh] w-56 text-ui-body" />
          </Card>
        </div>
      </div>
    </PageContent>
  );
}
