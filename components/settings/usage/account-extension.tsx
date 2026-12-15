import "server-only";
import type { AppLocale } from "@/i18n/config";
import type { ReactNode } from "react";

export function accountUsageSectionEnabled(): boolean {
  return false;
}

export function renderAccountUsageLoading(): ReactNode {
  return null;
}

export async function renderAccountUsageExtension(_input: {
  projectRef: string;
  locale: AppLocale;
}) {
  return null;
}
