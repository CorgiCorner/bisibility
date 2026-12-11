import "server-only";

import type { AppLocale } from "@/i18n/config";
import type { ReactNode } from "react";

export async function renderDashboardFreeCheckExtension(
  _input: Readonly<{ locale: AppLocale; projectRef: string }>,
): Promise<ReactNode> {
  return null;
}

export async function renderDashboardActivationExtension(
  _input: Readonly<{ locale: AppLocale; projectRef: string }>,
): Promise<ReactNode> {
  return null;
}
