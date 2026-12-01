import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";

const LEGACY_OAUTH_PATHS = new Set(["/oauth2/authorize", "/oauth2/consent", "/oauth2/token"]);

function textField(source: unknown, key: string) {
  if (!source || typeof source !== "object") return null;
  if (source instanceof URLSearchParams) {
    const value = source.get(key);
    return value && value.length > 0 ? value : null;
  }
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function requestedClientId(query: unknown, body: unknown) {
  const direct = textField(query, "client_id") ?? textField(body, "client_id");
  if (direct) return direct;
  const signed = textField(body, "oauth_query");
  if (!signed) return null;
  const clientId = new URLSearchParams(signed).get("client_id");
  return clientId && clientId.length > 0 ? clientId : null;
}

/**
 * Links one existing client to the single configured audience.
 * Rows created before this version, including ones written while the previous
 * server is still serving, have no client-resource row. The link is only the
 * audience those clients could already request.
 */
export async function ensureLegacyMcpClientLink(clientId: string | null, resourceUrl: string) {
  if (!clientId) return;
  const client = await prisma.oauthClient.findUnique({
    select: { clientId: true },
    where: { clientId },
  });
  if (!client) return;

  await prisma.oauthResource.upsert({
    where: { identifier: resourceUrl },
    create: { identifier: resourceUrl, name: resourceUrl },
    update: {},
  });
  await prisma.oauthClientResource.upsert({
    where: { clientId_resourceId: { clientId, resourceId: resourceUrl } },
    create: { clientId, resourceId: resourceUrl },
    update: {},
  });
}

export function legacyOauthResourcePlugin(resourceUrl: string): BetterAuthPlugin {
  return {
    id: "legacy-oauth-resource",
    hooks: {
      before: [
        {
          matcher(context) {
            return LEGACY_OAUTH_PATHS.has(context.path ?? "");
          },
          handler: createAuthMiddleware(async (ctx) => {
            await ensureLegacyMcpClientLink(requestedClientId(ctx.query, ctx.body), resourceUrl);
          }),
        },
      ],
    },
  };
}
