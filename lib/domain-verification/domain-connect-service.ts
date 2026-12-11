import "server-only";

import { type Actor, authorize } from "@/lib/auth/authorize";
import { validateReturnTo } from "@/lib/auth/return-to";
import { prisma } from "@/lib/db/prisma";
import { domainApex } from "@/lib/domain-verification/model";
import { requireTrackedDomain } from "@/lib/projects/tracked-domain";
import { detectDnsProvider } from "./dns-check";
import type { DnsProvider } from "./dns-provider";
import {
  buildDomainConnectApplyUrl,
  type DomainConnectDiscovery,
  type DomainConnectEnv,
  type DomainConnectTemplateStatus,
  discoverDomainConnect,
} from "./domain-connect";
import {
  issueDomainVerification,
  requireVerificationEnabled,
  verificationResource,
} from "./service";

export async function readProjectDnsProvider(
  projectId: string,
  actor: Actor,
  detect: (domain: string) => Promise<DnsProvider | null> = detectDnsProvider,
): Promise<DnsProvider | null> {
  authorize(actor, "update", { type: "project", projectId, requiredRole: "admin" });
  await requireVerificationEnabled();
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { domain: true },
  });
  if (!project?.domain) return null;
  let domain: string;
  try {
    domain = domainApex(project.domain);
  } catch {
    return null;
  }
  return detect(domain);
}

export type ProjectDomainConnectInfo = {
  providerDisplayName: string;
  providerId: string;
  ready: boolean;
  templateStatus: DomainConnectTemplateStatus;
};

export async function readProjectDomainConnect(
  projectId: string,
  actor: Actor,
  discover: (domain: string) => Promise<DomainConnectDiscovery> = discoverDomainConnect,
): Promise<ProjectDomainConnectInfo | null> {
  authorize(actor, "update", { type: "project", projectId, requiredRole: "admin" });
  await requireVerificationEnabled();
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { domain: true },
  });
  if (!project?.domain) return null;
  let domain: string;
  try {
    domain = domainApex(project.domain);
  } catch {
    return null;
  }
  const result = await discover(domain);
  if (!result.supported) return null;
  return {
    providerDisplayName: result.providerDisplayName,
    providerId: result.providerId,
    ready: result.ready,
    templateStatus: result.templateStatus,
  };
}

function buildDomainConnectReturnUrl(returnPath: string | undefined): string | null {
  if (!returnPath) return null;
  const safePath = validateReturnTo(returnPath);
  if (!safePath) return null;
  for (const candidate of [process.env.SITE_URL, process.env.BETTER_AUTH_URL]) {
    const trimmed = candidate?.trim();
    if (!trimmed || !URL.canParse(trimmed)) continue;
    const base = new URL(trimmed);
    const isDevLocal =
      base.protocol === "http:" && (base.hostname === "localhost" || base.hostname === "127.0.0.1");
    if (base.protocol !== "https:" && !isDevLocal) continue;
    const url = new URL(safePath, base.origin);
    if (url.origin !== base.origin) continue;
    url.searchParams.set("domainConnect", "returned");
    return url.toString();
  }
  return null;
}

export type PrepareProjectDomainConnectResult =
  | {
      ok: true;
      applyUrl: string;
      providerDisplayName: string;
      verification: ReturnType<typeof verificationResource>;
    }
  | {
      ok: false;
      reason: "not_supported" | "signing_not_configured" | "not_onboarded";
      verification: ReturnType<typeof verificationResource>;
    };

export async function prepareProjectDomainConnect(
  projectId: string,
  actor: Actor,
  input: { returnPath?: string } = {},
  deps: {
    discover?: (domain: string) => Promise<DomainConnectDiscovery>;
    env?: DomainConnectEnv;
    now?: Date;
  } = {},
): Promise<PrepareProjectDomainConnectResult> {
  authorize(actor, "update", { type: "project", projectId, requiredRole: "admin" });
  await requireVerificationEnabled();

  const now = deps.now ?? new Date();
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { domain: true },
  });
  const domain = domainApex(requireTrackedDomain(project));
  const existing = await prisma.projectDomainVerification.findUnique({
    where: { projectId_domain: { projectId, domain } },
  });

  const canReuseExisting =
    existing &&
    !existing.verifiedAt &&
    existing.method === "dns_txt" &&
    now.getTime() - existing.issuedAt.getTime() < 24 * 60 * 60 * 1000;

  const row = canReuseExisting
    ? existing
    : await issueDomainVerification(projectId, actor, { method: "dns_txt" });

  const discoverFn = deps.discover ?? discoverDomainConnect;
  const discovery = await discoverFn(row.domain);
  const verification = verificationResource(row);

  if (!discovery.supported) {
    return { ok: false, reason: "not_supported", verification };
  }
  if (!discovery.signingConfigured) {
    return { ok: false, reason: "signing_not_configured", verification };
  }
  if (discovery.templateStatus !== "supported") {
    return { ok: false, reason: "not_onboarded", verification };
  }

  const redirectUri = buildDomainConnectReturnUrl(input.returnPath);
  const applyUrl = buildDomainConnectApplyUrl({
    urlSyncUX: discovery.urlSyncUX,
    domain: row.domain,
    token: row.token,
    redirectUri,
    env: deps.env,
  });

  return {
    ok: true,
    applyUrl,
    providerDisplayName: discovery.providerDisplayName,
    verification,
  };
}
