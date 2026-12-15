"use client";

import { LoadingRegion } from "@/components/ui/LoadingSkeleton";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { renderOssAdminLoading } from "./admin-loading-layouts";

/** Client loading body rendered inside AdminRouteFrame for OSS admin routes. */
export function OssPageLoading({
  view,
  children,
}: Readonly<{ view: string; children?: ReactNode }>) {
  const t = useTranslations("instanceAdmin");
  const statusText =
    view === "Accounts"
      ? t("accounts.loading")
      : view === "Tasks"
        ? t("pages.loadingCases")
        : t("shell.refreshing");

  const gapClass =
    view === "Worker" || view === "Checks" || view === "Notifications" || view === "Tasks"
      ? "gap-5"
      : "gap-4";

  return (
    <LoadingRegion statusText={statusText} contentClassName={`grid min-w-0 ${gapClass}`}>
      {children ?? renderOssAdminLoading(view)}
    </LoadingRegion>
  );
}
