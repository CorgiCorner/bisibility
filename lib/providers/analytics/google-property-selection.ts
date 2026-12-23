import "server-only";

import { verifyProviderConnectionBeforeSave } from "@/lib/api/provider-verification";
import { requiredPublicAuditId, writeAudit } from "@/lib/auth/audit";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id";
import {
  activateSearchInsightsPropertyAndVerifyDomain,
  notifySearchConsoleDomainVerified,
  type syncSearchConsoleDomainVerification,
} from "@/lib/domain-verification/sync-search-console";
import type { GooglePropertySelectionResult } from "@/lib/integrations/types";
import { isOperationAccessDeniedError } from "@/lib/operations/access-error";
import { lockProjectForProviderMutation } from "@/lib/provider-allocations/project-lock";
import { decryptProviderCredentials, encryptSecret } from "@/lib/providers/crypto";
import { PROVIDER_CATALOG } from "@/lib/providers/registry";
import { searchInsightsPropertyKey } from "@/lib/search-insights/keys";
import { queueSearchInsightsImport } from "@/lib/search-insights/sync/ensure-import";
import { firstSyncIntentOnConnect } from "@/lib/traffic/first-sync-intent-state";
import { publishWorkerIntent } from "@/lib/worker-intents/realtime";
import { listGoogleSites, refreshGoogleAccessToken } from "./google-client";
import { googlePropertySaveFailure } from "./google-failure";
import { gscPropertyOptions } from "./google-property-options";
import { normalizeGa4PropertyId, normalizeGscProperty } from "./property-id";

/** A consented Google grant that waits for the user to pick a property. */
export type PendingGoogleGrant = {
  accountEmail?: string;
  actorId: string;
  projectId: string;
  provider: "ga4" | "gsc";
  refreshToken: string;
};

/**
 * Saves the chosen property as the project's connection and proves domain ownership from it.
 * The caller has already authorized the actor to manage this project's connections.
 */
export async function saveGooglePropertySelection(
  grant: PendingGoogleGrant,
  selection: string,
  onCommitted?: () => void,
): Promise<GooglePropertySelectionResult> {
  let property: string;
  let permissionLevel: string | undefined;
  if (grant.provider === "ga4") {
    const normalized = normalizeGa4PropertyId(selection);
    if (!normalized.ok) throw new Error(normalized.error.message);
    property = normalized.value;
  } else {
    const normalized = normalizeGscProperty(selection);
    if (!normalized.ok) throw new Error(normalized.error.message);
    let sites: Awaited<ReturnType<typeof listGoogleSites>>;
    try {
      const accessToken = await refreshGoogleAccessToken(grant.refreshToken);
      sites = await listGoogleSites(accessToken);
    } catch (error) {
      return googlePropertySaveFailure(grant.provider, error);
    }
    const selected = gscPropertyOptions(sites).find((site) => site.value === normalized.value);
    if (!selected) {
      throw new Error("Select a verified Search Console property from the connected account.");
    }
    property = selected.value;
    permissionLevel = selected.permissionLevel;
  }
  const provider = grant.provider;
  const providerDefinition = PROVIDER_CATALOG.find((item) => item.id === provider);
  if (!providerDefinition) throw new Error(`Unknown provider: ${provider}`);
  const credentials = {
    ...(grant.accountEmail ? { accountEmail: grant.accountEmail } : {}),
    apiKey: grant.refreshToken,
    login: property,
  };
  try {
    await verifyProviderConnectionBeforeSave({
      credentials,
      hasStoredCredentials: false,
      projectId: grant.projectId,
      provider: providerDefinition,
    });
  } catch (error) {
    if (isOperationAccessDeniedError(error) && error.reason === "activation_required") throw error;
    return googlePropertySaveFailure(provider, error);
  }
  const where = { projectId_provider: { projectId: grant.projectId, provider } };
  const savedConnection = await prisma.$transaction(async (tx) => {
    await lockProjectForProviderMutation(tx, grant.projectId);
    const before = await tx.providerConnection.findUnique({ where });
    const previousProperty = decryptProviderCredentials(before?.credentialsEncrypted).login ?? null;
    const after = { enabled: true, kind: "analytics", status: "connected" };
    const firstSyncIntent = firstSyncIntentOnConnect(before, after);
    const data = {
      credentialsEncrypted: encryptSecret(JSON.stringify(credentials)),
      enabled: true,
      ...firstSyncIntent,
      kind: "analytics" as const,
      publicId: before?.publicId ?? makePublicId("conn"),
      status: "connected" as const,
    };
    const saved = await tx.providerConnection.upsert({
      create: { ...data, priority: 100, projectId: grant.projectId, provider },
      select: { id: true, publicId: true },
      update: data,
      where,
    });
    let gscVerificationSync:
      | Awaited<ReturnType<typeof syncSearchConsoleDomainVerification>>
      | undefined;
    if (provider === "gsc") {
      const key = searchInsightsPropertyKey(property);
      gscVerificationSync = await activateSearchInsightsPropertyAndVerifyDomain(tx, {
        projectId: grant.projectId,
        actorId: grant.actorId,
        propertyKey: key ?? "",
        fallbackProperty: property,
        permissionLevel,
      });
    }
    await writeAudit(
      {
        action: before ? "provider.update" : "provider.connect",
        actorId: grant.actorId,
        after: {
          hasCredentials: true,
          ...(permissionLevel ? { permissionLevel } : {}),
          property,
          provider,
        },
        before: before
          ? {
              hasCredentials: Boolean(before.credentialsEncrypted),
              property: previousProperty,
              provider,
            }
          : null,
        projectId: grant.projectId,
        targetId: requiredPublicAuditId(saved.publicId, "conn", "Provider connection"),
        targetType: "provider_connection",
      },
      tx,
    );
    return { saved, shouldWake: "firstSyncRequestedAt" in firstSyncIntent, gscVerificationSync };
  });
  if (savedConnection.gscVerificationSync)
    notifySearchConsoleDomainVerified(savedConnection.gscVerificationSync);
  onCommitted?.();
  if (savedConnection.shouldWake)
    void publishWorkerIntent("traffic_first_sync").catch(() => undefined);
  if (provider === "gsc" || provider === "ga4") {
    await queueSearchInsightsImport({ projectId: grant.projectId, property, source: provider });
  }
  return { property };
}
