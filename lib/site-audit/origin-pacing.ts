import "server-only";

import { randomUUID } from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { AuditOriginDeferredError, type AuditTransport, waitForAuditRetry } from "./fetch";

type PacingDb = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;
const MAX_RETRY_DELAY_MS = 30 * 24 * 60 * 60 * 1000;

export async function reserveSiteAuditOrigin(db: PacingDb, origin: string, token: string) {
  // The 15-second recovery lease allows for a 4-second request, body cancellation, and dispatch cleanup.
  const [held] = await db.$queryRaw<{ token: string }[]>`
    INSERT INTO site_audit_origin_pacing (origin, token, "leasedUntil", "requestAfter")
    VALUES (${origin}, ${token}, (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '15 seconds',
            (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '1 second')
    ON CONFLICT (origin) DO UPDATE SET token = EXCLUDED.token,
      "leasedUntil" = (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '15 seconds',
      "requestAfter" = (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '1 second'
    WHERE (site_audit_origin_pacing."leasedUntil" IS NULL OR
           site_audit_origin_pacing."leasedUntil" <= clock_timestamp() AT TIME ZONE 'UTC')
      AND site_audit_origin_pacing."requestAfter" <= clock_timestamp() AT TIME ZONE 'UTC'
    RETURNING token
  `;
  return held?.token === token;
}

export async function delaySiteAuditOrigin(db: PacingDb, origin: string, retryAfterMs: number) {
  const delayMs = Math.min(MAX_RETRY_DELAY_MS, retryAfterMs);
  await db.$executeRaw`
    UPDATE site_audit_origin_pacing SET "requestAfter" = GREATEST("requestAfter",
      (clock_timestamp() AT TIME ZONE 'UTC') + ${delayMs} * INTERVAL '1 millisecond')
    WHERE origin = ${origin}
  `;
}

export async function releaseSiteAuditOrigin(db: PacingDb, origin: string, token: string) {
  await db.$executeRaw`
    UPDATE site_audit_origin_pacing SET token = NULL, "leasedUntil" = NULL,
      "requestAfter" = GREATEST("requestAfter", (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '1 second')
    WHERE origin = ${origin} AND token = ${token}
  `;
}

export function siteAuditPacingTransport(
  db: PacingDb,
  beforeSend?: (url: URL) => Promise<void>,
): AuditTransport {
  return {
    async reserveRequest({ url, deadline, signal }) {
      const token = randomUUID();
      const origin = url.origin;
      while (Date.now() < deadline && !signal.aborted) {
        if (await reserveSiteAuditOrigin(db, origin, token)) {
          return {
            beforeSend: beforeSend ? () => beforeSend(url) : undefined,
            cooldown: (retryAfterMs) => delaySiteAuditOrigin(db, origin, retryAfterMs),
            release: () => releaseSiteAuditOrigin(db, origin, token),
          };
        }
        const [row] = await db.$queryRaw<{ waitMs: number; cooldownMs: number }[]>`
          SELECT LEAST(1000, GREATEST(0, extract(epoch FROM (
            GREATEST("requestAfter", "leasedUntil") - (clock_timestamp() AT TIME ZONE 'UTC')
          )) * 1000))::integer AS "waitMs",
          (extract(epoch FROM ("requestAfter" - (clock_timestamp() AT TIME ZONE 'UTC'))) * 1000)::double precision AS "cooldownMs"
          FROM site_audit_origin_pacing WHERE origin = ${origin}
        `;
        const remaining = deadline - Date.now();
        if (row && row.cooldownMs > Math.max(1_000, remaining))
          throw new AuditOriginDeferredError("origin_throttled");
        if (remaining <= 0) break;
        const wait = Math.max(200, row?.waitMs ?? 200) + Math.floor(Math.random() * 100);
        await waitForAuditRetry(Math.min(remaining, wait), signal).catch(() => {
          throw new AuditOriginDeferredError();
        });
      }
      throw new AuditOriginDeferredError();
    },
  };
}
