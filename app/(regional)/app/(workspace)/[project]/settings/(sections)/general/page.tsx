import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { UsageDisplayControls } from "@/components/metering/UsageDisplayControls";
import { renderFirstCheckOfferSlot } from "@/components/onboarding/FirstCheckOfferExtension";
import { DomainVerificationCard } from "@/components/settings/general/DomainVerificationCard";
import { GeneralSettingsSection } from "@/components/settings/general/GeneralSettingsSection";
import { SettingsShell } from "@/components/settings/shell/SettingsShell";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { validateReturnTo } from "@/lib/auth/return-to";
import { domainVerificationEnabled } from "@/lib/domain-verification/feature";
import { readDomainVerification, verificationResource } from "@/lib/domain-verification/service";
import { isGoogleOAuthConfigured } from "@/lib/providers/analytics/google-client";
import { gscInstallUrl } from "@/lib/providers/analytics/gsc-install-url";
import { requireReadableProject } from "@/lib/queries/_auth";
import { getSettings } from "@/lib/queries/settings";
import { appPath, asProjectRef } from "@/lib/routing/app-path";

type GeneralSettingsPageProps = {
  params: Promise<{ project: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function GeneralSettingsPage({
  params,
  searchParams,
}: Readonly<GeneralSettingsPageProps>) {
  const [{ project: projectRef }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams ?? Promise.resolve(undefined),
  ]);
  const rawReturnTo = Array.isArray(resolvedSearchParams?.return_to)
    ? resolvedSearchParams.return_to[0]
    : resolvedSearchParams?.return_to;
  const candidateReturnTo = validateReturnTo(rawReturnTo);
  const returnTo = candidateReturnTo?.startsWith("/app") ? candidateReturnTo : null;
  const [settings, access, runtime] = await Promise.all([
    getSettings(projectRef),
    requireReadableProject(projectRef),
    resolveRegionalDocumentLocale(),
  ]);
  const messages = await loadCoreMessages(runtime.locale, [
    "shared",
    "projectSettingsShell",
    "projectSettingsGeneral",
    "projectSettingsUsage",
  ]);
  const projectRole = getProjectRole(access.actor, access.project.id);
  const writable = settings.project.writeMode === "active";
  const showDomainVerification =
    canProjectAction(projectRole, "manage", "project") && (await domainVerificationEnabled());
  const domainVerification = showDomainVerification
    ? verificationResource(await readDomainVerification(access.project.id, access.actor))
    : null;
  const freeCheckOfferSlot = showDomainVerification
    ? await renderFirstCheckOfferSlot({
        locale: runtime.locale,
        projectRef: access.project.publicId,
        returnPath: appPath(access.project.publicId, "settings/general"),
        surface: "notice",
      }).catch(() => null)
    : null;
  const canEditProject = writable && canProjectAction(projectRole, "update", "project");
  const gscInstallHref =
    writable && isGoogleOAuthConfigured()
      ? gscInstallUrl(access.project.publicId, appPath(access.project.publicId, "search-console"))
      : null;
  const providersHref = appPath(access.project.publicId, "providers");

  return (
    <SettingsShell activeSection="general" projectRef={asProjectRef(access.project.publicId)}>
      <div data-settings-section-slot="general">
        <FeatureMessagesProvider
          locale={runtime.locale}
          messages={messages}
          timeZone={runtime.timeZone}
        >
          <GeneralSettingsSection canEditProject={canEditProject} project={settings.project} />
          {showDomainVerification && (
            <div className="mt-5 max-w-[640px]" id="domain-verification">
              <DomainVerificationCard
                key={`${access.project.publicId}:${settings.project.domain}:${JSON.stringify(domainVerification)}`}
                projectId={access.project.publicId}
                initial={domainVerification}
                canEdit={writable}
                gscInstallHref={gscInstallHref}
                providersHref={providersHref}
                returnTo={returnTo ?? undefined}
              />
            </div>
          )}
          {freeCheckOfferSlot ? (
            <div className="mt-4 max-w-[640px]">{freeCheckOfferSlot}</div>
          ) : null}
          <div className="mt-5 max-w-[640px]">
            <UsageDisplayControls />
          </div>
        </FeatureMessagesProvider>
      </div>
    </SettingsShell>
  );
}
