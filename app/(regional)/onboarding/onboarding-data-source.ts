import "server-only";
import { wrapWithFirstCheckOffer } from "@/components/onboarding/FirstCheckOfferExtension";
import { renderAccountDataSourceExtension } from "@/components/settings/AccountDataSourceExtension";
import type { AppLocale } from "@/i18n/config";
import { readDemoConfig } from "@/lib/demo/config";
import type { ReactNode } from "react";

type ProjectScope = Readonly<{
  actor: { id: string };
  project: { ownerId: string; publicId: string };
}> | null;

type OfferContext = Readonly<{
  actorId?: string | null;
  locale: AppLocale;
  providerConnected?: boolean;
  returnPath?: string;
}>;

export async function renderOnboardingDataSourceExtension(
  children: ReactNode,
  scope: ProjectScope,
  offer?: OfferContext,
) {
  if (readDemoConfig().kind !== "disabled") return children;
  const wrapped = offer
    ? await wrapWithFirstCheckOffer(children, {
        actorId: scope?.actor.id ?? offer.actorId ?? null,
        locale: offer.locale,
        projectRef: scope?.project.publicId ?? null,
        providerConnected: offer.providerConnected,
        returnPath: offer.returnPath,
        surface: "onboarding",
      })
    : children;
  return renderAccountDataSourceExtension(wrapped, {
    // New projects belong to the actor; their client-only step transition keeps this context.
    onboardingOffer: scope === null || scope.actor.id === scope.project.ownerId,
  });
}
