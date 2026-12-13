import "server-only";

import { prisma } from "@/lib/db/prisma";
import { decryptProviderCredentials } from "@/lib/providers/crypto";
import {
  resolveSearchInsightsConnectionState,
  type SearchInsightsConnectionStatus,
} from "@/lib/search-insights/connection-state";
import { searchInsightsPropertyKey } from "@/lib/search-insights/keys";
import { SEARCH_INSIGHTS_SOURCE } from "@/lib/search-insights/sync/credentials";
import { type SearchInsightsProperty, searchInsightsProperty } from "./context-model";

export type SearchInsightsPropertyView = "active" | "archived";

export type SearchInsightsConnection = {
  property: SearchInsightsProperty | null;
  status: SearchInsightsConnectionStatus;
};

async function readConnection(projectId: string): Promise<SearchInsightsConnection> {
  const connection = await prisma.providerConnection.findUnique({
    select: { credentialsEncrypted: true, status: true },
    where: { projectId_provider: { projectId, provider: SEARCH_INSIGHTS_SOURCE } },
  });
  if (!connection) return { property: null, status: "not_connected" };

  let stored: string | undefined;
  try {
    stored = decryptProviderCredentials(connection.credentialsEncrypted).login;
  } catch {
    stored = undefined;
  }
  const state = resolveSearchInsightsConnectionState({
    providerStatus: connection.status,
    storedProperty: stored,
  });
  return {
    property: state.propertyKey ? searchInsightsProperty(state.propertyKey) : null,
    status: state.status,
  };
}

async function resolvePropertyView(
  projectId: string,
  activeProperty: string | null,
  requested: string | null,
) {
  if (!requested || requested === activeProperty) {
    return { ga4PropertyId: null, property: activeProperty, view: "active" as const };
  }
  const archived = await prisma.searchInsightsPropertyRegistry.findFirst({
    select: { ga4PropertyId: true, propertyKey: true },
    where: { projectId, propertyKey: requested, status: "archived" },
  });
  return archived
    ? {
        ga4PropertyId: archived.ga4PropertyId,
        property: archived.propertyKey,
        view: "archived" as const,
      }
    : { ga4PropertyId: null, property: activeProperty, view: "active" as const };
}

export async function readSearchInsightsPropertyScope(projectId: string, property?: string) {
  const connection = await readConnection(projectId);
  const requested = property ? searchInsightsPropertyKey(property) : null;
  const selection = await resolvePropertyView(
    projectId,
    connection.property?.value ?? null,
    requested,
  );
  return {
    connection,
    selection,
    matchesRequested:
      property === undefined || (requested !== null && requested === selection.property),
  };
}
