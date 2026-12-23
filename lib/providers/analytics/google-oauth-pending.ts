import "server-only";
import {
  getActionActor,
  requireProjectScope,
  revalidateProviderViews,
} from "@/lib/actions/_shared";
import type { GoogleOAuthSetup, GooglePropertySelectionResult } from "@/lib/integrations/types";
import { isOperationAccessDeniedError } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { decryptSecret, encryptSecret } from "@/lib/providers/crypto";
import {
  classifyProviderFailure,
  type ProviderFailureClass,
  ProviderHttpError,
} from "@/lib/providers/failure-class";
import { cookies } from "next/headers";
import { z } from "zod";
import { listGa4Properties, listGoogleSites, refreshGoogleAccessToken } from "./google-client";
import { googlePropertyFailure, googlePropertyFailureCopy } from "./google-failure";
import { pendingGscContext } from "./google-oauth-pending-gsc-context";
import { ga4PropertyOptions, gscPropertyOptions } from "./google-property-options";
import { saveGooglePropertySelection } from "./google-property-selection";

const GOOGLE_OAUTH_PENDING_COOKIE = "google_oauth_pending";
export const GOOGLE_OAUTH_PENDING_TTL_MS = 10 * 60 * 1000;
const pendingSchema = z.object({
  accountEmail: z.string().email().max(320).optional(),
  actorId: z.string().trim().min(1).max(120),
  issuedAt: z.number().int(),
  projectId: z.string().trim().min(1).max(120),
  property: z.string().trim().max(300).default(""),
  provider: z.enum(["gsc", "ga4"]),
  refreshToken: z.string().trim().min(1),
});

type PendingGoogleOAuth = z.infer<typeof pendingSchema>;

function parsePending(raw: string | undefined, now = new Date()): PendingGoogleOAuth | null {
  if (!raw) return null;
  try {
    const pending = pendingSchema.parse(JSON.parse(decryptSecret(raw)));
    if (now.getTime() - pending.issuedAt > GOOGLE_OAUTH_PENDING_TTL_MS) return null;
    return pending;
  } catch {
    return null;
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    maxAge: Math.floor(GOOGLE_OAUTH_PENDING_TTL_MS / 1000),
    path: "/",
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
}

export async function storePendingGoogleOAuth(input: {
  accountEmail?: string;
  actorId: string;
  projectId: string;
  property?: string;
  provider: "ga4" | "gsc";
  refreshToken: string;
}) {
  const value = encryptSecret(
    JSON.stringify({
      ...input,
      issuedAt: Date.now(),
      property: input.property ?? "",
    } satisfies PendingGoogleOAuth),
  );
  (await cookies()).set(GOOGLE_OAUTH_PENDING_COOKIE, value, cookieOptions());
}

async function pendingForProject(projectId: string) {
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "manage", projectId, {
    type: "provider_connection",
  });
  const cookieStore = await cookies();
  const pending = parsePending(cookieStore.get(GOOGLE_OAUTH_PENDING_COOKIE)?.value);
  if (!pending || pending.actorId !== actor.id || pending.projectId !== project.id) return null;
  return { actor, cookieStore, pending, project };
}

export async function getPendingGoogleOAuthProvider(projectId: string) {
  return (await pendingForProject(projectId))?.pending.provider ?? null;
}

export async function cancelPendingGoogleOAuth(
  projectId: string,
  onCommitted?: (actor: Awaited<ReturnType<typeof getActionActor>>) => void,
) {
  const context = await pendingForProject(projectId);
  if (!context) return { status: "not_found" as const };
  context.cookieStore.delete(GOOGLE_OAUTH_PENDING_COOKIE);
  onCommitted?.(context.actor);
  return { status: "cancelled" as const };
}

export function formatGooglePropertyDiscoveryLog(input: {
  failureClass: ProviderFailureClass;
  httpStatus?: number;
  provider: "ga4" | "gsc";
}) {
  return `[google] property discovery failed | provider ${input.provider} | class ${input.failureClass}${
    input.httpStatus === undefined ? "" : ` | status ${input.httpStatus}`
  }`;
}

export async function getPendingGoogleOAuthSetup(
  projectId: string,
): Promise<GoogleOAuthSetup | null> {
  const context = await pendingForProject(projectId);
  if (!context) return null;
  try {
    await assertRequestAccess(context.project.id, { provider: context.pending.provider });
    const accessToken = await refreshGoogleAccessToken(context.pending.refreshToken);
    const properties =
      context.pending.provider === "ga4"
        ? ga4PropertyOptions(await listGa4Properties(accessToken))
        : gscPropertyOptions(await listGoogleSites(accessToken));
    const gscContext =
      context.pending.provider === "gsc" ? await pendingGscContext(context.project.id) : {};
    return {
      ...gscContext,
      ...(context.pending.accountEmail ? { accountEmail: context.pending.accountEmail } : {}),
      ...(context.pending.property ? { preferredProperty: context.pending.property } : {}),
      properties,
      provider: context.pending.provider,
    };
  } catch (error) {
    if (isOperationAccessDeniedError(error) && error.reason === "activation_required")
      return { properties: [], provider: context.pending.provider, reason: error.reason };
    const failureClass = classifyProviderFailure(error);
    const failure = googlePropertyFailure(error);
    console.info(
      formatGooglePropertyDiscoveryLog({
        failureClass,
        ...(error instanceof ProviderHttpError ? { httpStatus: error.status } : {}),
        provider: context.pending.provider,
      }),
    );
    return {
      ...(context.pending.accountEmail ? { accountEmail: context.pending.accountEmail } : {}),
      error: googlePropertyFailureCopy(failure),
      failure,
      ...(["reconnect", "reauthorize"].includes(failure.action) ? { requiresReauth: true } : {}),
      failureClass,
      properties: [],
      ...(context.pending.property ? { preferredProperty: context.pending.property } : {}),
      provider: context.pending.provider,
    };
  }
}

export async function completePendingGooglePropertySelection(
  input: { projectId: string; property: string },
  onCommitted?: (actor: Awaited<ReturnType<typeof getActionActor>>) => void,
): Promise<GooglePropertySelectionResult> {
  const context = await pendingForProject(input.projectId);
  if (!context) return { status: "reauth_required" };
  await assertRequestAccess(context.project.id, { provider: context.pending.provider });

  const result = await saveGooglePropertySelection(
    {
      ...(context.pending.accountEmail ? { accountEmail: context.pending.accountEmail } : {}),
      actorId: context.actor.id,
      projectId: context.project.id,
      provider: context.pending.provider,
      refreshToken: context.pending.refreshToken,
    },
    input.property,
    () => {
      onCommitted?.(context.actor);
      context.cookieStore.delete(GOOGLE_OAUTH_PENDING_COOKIE);
    },
  );
  if ("property" in result) revalidateProviderViews();
  return result;
}
