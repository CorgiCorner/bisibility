"use client";

import { demoActions, serverActions } from "@/components/integrations/ConnectDrawerActions";
import {
  ActionNotice,
  ActivityList,
  ConnectionOkBanner,
  CredentialFields,
  useConnectionTestMessage,
} from "@/components/integrations/ConnectDrawerControls";
import { ConnectDrawerFooter } from "@/components/integrations/ConnectDrawerFooter";
import { ConnectDrawerOauth } from "@/components/integrations/ConnectDrawerOauth";
import {
  type ConnectFormValues,
  connectInput,
  drawerFormSchema,
  type Notice,
  type PendingAction,
  providerActionErrorNotice,
  testInput,
  testNotice,
} from "@/components/integrations/ConnectDrawerSchema";
import { PageSpeedKeyHelp } from "@/components/integrations/PageSpeedKeyHelp";
import {
  oauthScopes,
  providerAuthMode,
  providerCredentialFields,
  providerMode,
} from "@/components/integrations/provider-auth";
import {
  credentialFieldsSignature,
  hasRequiredCredentialFields,
} from "@/components/integrations/provider-credentials";
import { ConnectionRatePanel } from "@/components/provider-management/ConnectionRatePanel";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/toast-context";
import { capacityActionClient } from "@/lib/capacity/action";
import { useZodForm } from "@/lib/forms/use-zod-form";
import type {
  IntegrationProviderData,
  ProviderActionHandlers,
  ProviderTestResult,
} from "@/lib/integrations/types";
import type { ProjectRef } from "@/lib/routing/app-path";
import type { SearchSyncPreflightPlan } from "@/lib/search-insights/sync/plan";
import { useTranslations } from "next-intl";
import { useState } from "react";

export type ConnectDrawerProps = {
  actions?: ProviderActionHandlers;
  deploymentMode?: "cloud" | "self-host";
  open: boolean;
  onClose: () => void;
  projectId?: string;
  projectRef?: ProjectRef;
  provider: IntegrationProviderData;
  searchSyncPlan?: SearchSyncPreflightPlan;
};

function drawerNoticeCopy(t: ReturnType<typeof useTranslations<"projectIntegrations.drawer">>) {
  return {
    appUpdateRequired: t("appUpdateRequired"),
    connectionTestFailed: t("connectionTestFailed"),
    connectionTestPassed: t("connectionTestPassed"),
    providerActionFailed: t("providerActionFailed"),
    providerActionFailedMessage: t("providerActionFailedMessage"),
  };
}

export function ConnectDrawer({
  actions,
  deploymentMode = "self-host",
  open,
  onClose,
  projectId = "prj_storybook",
  projectRef,
  provider,
  searchSyncPlan,
}: Readonly<ConnectDrawerProps>) {
  const t = useTranslations("projectIntegrations.drawer");
  const { showToast } = useToast();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [testedCredentialSignature, setTestedCredentialSignature] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null);
  const [testState, setTestState] = useState<"idle" | "ok" | "testing">("idle");
  const testSuccessMessage = useConnectionTestMessage(provider.id, testResult);
  const { readOnly } = useProjectWriteMode();
  const formId = `connect-${provider.id}`;
  const mode = providerMode(provider);
  const authMode = providerAuthMode(provider);
  const activeActions = actions ?? (projectId === "prj_storybook" ? demoActions : serverActions);
  const formDefaults = {
    endpoint: provider.drawer.defaults.endpoint,
    login: provider.drawer.defaults.login,
    projectId,
    providerId: provider.id as ConnectFormValues["providerId"],
    secret: provider.drawer.defaults.secret,
  };
  const form = useZodForm<ConnectFormValues>(drawerFormSchema, {
    defaultValues: formDefaults,
  });
  const errors = form.formState.errors;
  const busy = pendingAction !== null;
  const isManage = mode === "manage";
  const unavailable = provider.kind === "model" && provider.status === "planned";
  const credentialFields = providerCredentialFields(provider);
  const [initialCredentialSignature, setInitialCredentialSignature] = useState(() =>
    credentialFieldsSignature(credentialFields, formDefaults),
  );
  const formValues = form.watch();
  const currentCredentialSignature = credentialFieldsSignature(credentialFields, formValues);
  const credentialFieldsChanged = currentCredentialSignature !== initialCredentialSignature;
  const requiresSuccessfulTest =
    authMode === "key" &&
    (provider.credentialSource === "hosted" || !isManage || credentialFieldsChanged);
  const hasCurrentSuccessfulTest =
    !requiresSuccessfulTest ||
    (testState === "ok" && testedCredentialSignature === currentCredentialSignature);
  // Blank fields on a connected provider fall back to the stored credentials
  // server-side, so only the initial connect requires every field locally.
  const missingTestCredentials =
    requiresSuccessfulTest &&
    (!isManage || provider.credentialSource === "hosted") &&
    !hasRequiredCredentialFields(credentialFields, formValues);
  let displayedTestState: "idle" | "ok" | "testing" = "idle";
  if (pendingAction === "test") displayedTestState = "testing";
  else if (requiresSuccessfulTest && hasCurrentSuccessfulTest) displayedTestState = "ok";
  const saveDisabled =
    requiresSuccessfulTest && (!hasCurrentSuccessfulTest || missingTestCredentials);

  async function runAction(action: PendingAction, work: () => Promise<Notice | null>) {
    if (readOnly) {
      return;
    }
    setPendingAction(action);
    setNotice(null);
    try {
      setNotice(await work());
    } catch (error) {
      setNotice(providerActionErrorNotice(error, drawerNoticeCopy(t)));
    } finally {
      setPendingAction(null);
    }
  }

  const handleSave = form.handleSubmit((values) =>
    runAction("save", async () => {
      if (unavailable) return null;
      if (saveDisabled) {
        return {
          message: t("testRequiredMessage"),
          ok: false,
          title: t("testRequiredTitle"),
        };
      }
      await capacityActionClient(activeActions.connectProvider)(
        connectInput(values, {
          expectedConnectionId: provider.connectionId ?? null,
          expectedConnectionUpdatedAt: provider.connectionUpdatedAt ?? null,
          expectedCredentialSource: provider.credentialSource ?? "own",
        }),
      );
      const savedValues = { ...values, secret: "" };
      form.reset(savedValues);
      setInitialCredentialSignature(credentialFieldsSignature(credentialFields, savedValues));
      setTestedCredentialSignature(null);
      setTestResult(null);
      setTestState("idle");
      showToast(
        t(provider.kind === "analytics" ? "connectionSavedTraffic" : "connectionSaved", {
          provider: provider.name,
        }),
        { severity: "success" },
      );
      onClose();
      return null;
    }),
  );

  function handleTest() {
    if (readOnly || unavailable) {
      return;
    }
    form
      .handleSubmit(async (values) => {
        setPendingAction("test");
        setNotice(null);
        setTestResult(null);
        setTestState("testing");
        try {
          const result = await activeActions.testProviderConnection(testInput(values));
          if (result.ok) {
            setTestedCredentialSignature(credentialFieldsSignature(credentialFields, values));
            setTestResult(result);
            setTestState("ok");
            return;
          }
          setTestedCredentialSignature(null);
          setNotice(testNotice(result, drawerNoticeCopy(t)));
          setTestState("idle");
        } catch (error) {
          setTestedCredentialSignature(null);
          setNotice(providerActionErrorNotice(error, drawerNoticeCopy(t)));
          setTestState("idle");
        } finally {
          setPendingAction(null);
        }
      })()
      .catch((error) => setNotice(providerActionErrorNotice(error, drawerNoticeCopy(t))));
  }

  const footer =
    unavailable || (authMode === "oauth" && !isManage) ? undefined : (
      <ConnectDrawerFooter
        busy={busy}
        formId={formId}
        isManage={isManage}
        oauthOnly={authMode === "oauth"}
        onTest={handleTest}
        pendingAction={pendingAction}
        saveDisabled={saveDisabled}
        testDisabled={missingTestCredentials}
        testState={displayedTestState}
      />
    );

  const titleCopy =
    authMode === "oauth"
      ? deploymentMode === "cloud"
        ? t("oauthTitleCloud")
        : t("oauthTitleSelfHost")
      : t("keyTitle");

  const title = (
    <span className="block">
      <span className="block truncate">{provider.name}</span>
      <span className="mt-[3px] block text-[13px] font-normal leading-normal tracking-normal text-fg-muted">
        {titleCopy}
      </span>
    </span>
  );

  return (
    <Sheet footer={footer} onClose={onClose} open={open} title={title}>
      <div className="flex flex-col gap-5">
        {!isManage && provider.id === "ahrefs" ? (
          <p className="m-0 text-[12px] leading-5 text-fg-muted">{t("ahrefsSyncSchedule")}</p>
        ) : null}
        {!isManage && provider.id === "pagespeed" ? <PageSpeedKeyHelp provider={provider} /> : null}
        {unavailable ? (
          <p className="m-0 text-[12px] leading-5 text-fg-muted">{provider.description}</p>
        ) : (
          <form className="flex flex-col gap-5" id={formId} onSubmit={handleSave}>
            <input type="hidden" {...form.register("projectId")} />
            <input type="hidden" {...form.register("providerId")} />
            {authMode === "oauth" ? (
              <ConnectDrawerOauth
                completePropertySelection={activeActions.completeGooglePropertySelection}
                disconnectProvider={activeActions.disconnectProvider}
                loadStoredProperties={activeActions.loadStoredGoogleProperties}
                onDisconnected={onClose}
                projectId={projectId}
                projectRef={projectRef}
                provider={provider}
                saveStoredProperty={activeActions.saveStoredGoogleProperty}
                scopes={oauthScopes(provider)}
                syncPlan={provider.id === "gsc" ? searchSyncPlan : undefined}
              />
            ) : (
              <>
                <CredentialFields errors={errors} form={form} provider={provider} />
                {notice ? <ActionNotice notice={notice} size="input" /> : null}
              </>
            )}
            {requiresSuccessfulTest && hasCurrentSuccessfulTest && testState === "ok" ? (
              <ConnectionOkBanner
                message={testSuccessMessage}
                detail={t("testPassedUnsavedMessage", {
                  action: isManage ? t("saveChanges") : t("connectProvider"),
                })}
              />
            ) : null}
          </form>
        )}
        {/* Each rate saves through its own form, which cannot sit inside the connection form. */}
        {provider.kind === "serp" ? (
          <ConnectionRatePanel
            connected={isManage}
            projectId={projectId}
            providerId={provider.id}
            readOnlyRates={provider.credentialSource === "hosted"}
          />
        ) : null}
        {provider.kind === "serp" ? <ActivityList provider={provider} /> : null}
        {authMode === "oauth" && notice ? <ActionNotice notice={notice} size="input" /> : null}
      </div>
    </Sheet>
  );
}
