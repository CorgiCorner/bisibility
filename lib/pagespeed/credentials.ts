import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { HostedPageSpeedAccess } from "@/lib/pagespeed/admission";
import { decryptProviderCredentials } from "@/lib/providers/crypto";
import { hostedPageSpeedAccess } from "./hosted-extension";

export type PageSpeedCredentials =
  { key: string; source: "own" } | (HostedPageSpeedAccess & { source: "hosted" });

export async function resolvePageSpeedCredentials(
  projectId: string,
  now: Date,
): Promise<PageSpeedCredentials | null> {
  const own = await prisma.providerConnection.findUnique({
    where: { projectId_provider: { projectId, provider: "pagespeed" } },
    select: { enabled: true, status: true, credentialsEncrypted: true },
  });
  // A paused or broken own connection must never silently switch to a shared key.
  if (own?.credentialsEncrypted) {
    if (!own.enabled || own.status !== "connected") return null;
    try {
      const key = decryptProviderCredentials(own.credentialsEncrypted).apiKey;
      return key ? { key, source: "own" } : null;
    } catch {
      return null;
    }
  }
  const hosted = await hostedPageSpeedAccess(projectId, now);
  return hosted ? { ...hosted, source: "hosted" } : null;
}
