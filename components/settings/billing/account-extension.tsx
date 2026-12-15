import "server-only";
import type { AppLocale } from "@/i18n/config";
import type { ReactNode } from "react";

export function accountBillingSectionEnabled(): boolean {
  return false;
}

export function renderAccountBillingLoading(): ReactNode {
  return null;
}

export async function renderAccountSettingsExtension(_input: {
  projectRef: string;
  locale: AppLocale;
  cursor?: string | null;
}) {
  return null;
}
