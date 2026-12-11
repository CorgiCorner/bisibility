import "server-only";

import type { AppLocale } from "@/i18n/config";
import type { ReactNode } from "react";

export async function renderFirstCheckOfferSlot(
  _props: Readonly<{
    locale: AppLocale;
    projectRef: string;
    returnPath?: string;
    surface: "getting_started" | "onboarding" | "dashboard" | "notice";
  }>,
): Promise<ReactNode> {
  return null;
}

export async function isFreeFirstCheckOnboardingActive(
  _props: Readonly<{
    actorId: string | null;
    projectId: string | null;
    providerConnected: boolean;
  }>,
): Promise<boolean> {
  return false;
}

export async function wrapWithFirstCheckOffer(
  children: ReactNode,
  _props: Readonly<{
    actorId?: string | null;
    locale: AppLocale;
    projectRef: string | null;
    providerConnected?: boolean;
    returnPath?: string;
    surface: "getting_started" | "onboarding" | "dashboard" | "notice";
  }>,
): Promise<ReactNode> {
  return children;
}
