import "server-only";

import { isProjectDomainVerified } from "@/lib/domain-verification/service";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { parse } from "tldts";
import { AuditOriginDeferredError } from "./fetch";
import { siteAuditPacingTransport } from "./origin-pacing";
import { urlHash } from "./target";

export const UNVERIFIED_REQUESTS_PER_DAY = 1000;

function originDomainKey(url: URL) {
  const host = url.hostname;
  const apex = parse(host, { allowPrivateDomains: true }).domain;
  return urlHash(apex && host === `www.${apex}` ? apex : host);
}

export async function recordUnverifiedOriginRequest(db: PrismaClient, origin: URL) {
  const key = originDomainKey(origin);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`site-audit-window:${key}`}, 0))`;
    const [limitHit] = await tx.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM site_audit_origin_requests WHERE "domainKey" = ${key}
        AND "attemptedAt" > (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '24 hours'
      ORDER BY "attemptedAt" DESC
      OFFSET ${UNVERIFIED_REQUESTS_PER_DAY - 1} LIMIT 1
    `;
    if (limitHit) throw new AuditOriginDeferredError("unverified_origin_window");
    await tx.$executeRaw`
      INSERT INTO site_audit_origin_requests ("domainKey", "attemptedAt")
      VALUES (${key}, clock_timestamp() AT TIME ZONE 'UTC')
    `;
  });
}

export function siteAuditNetworkTransport(db: PrismaClient, projectId: string) {
  const proofByHost = new Map<string, Promise<boolean>>();
  return siteAuditPacingTransport(db, async (url) => {
    let proof = proofByHost.get(url.hostname);
    if (!proof) {
      proof = isProjectDomainVerified(projectId, url.hostname, db);
      proofByHost.set(url.hostname, proof);
    }
    if (!(await proof)) await recordUnverifiedOriginRequest(db, url);
  });
}

export async function pruneSiteAuditOriginWindows(db: PrismaClient) {
  const cap = 2_000;
  for (let step = 0; step < 10; step++) {
    const deleted = await db.$executeRaw`
      DELETE FROM site_audit_origin_requests WHERE id IN (
        SELECT id FROM site_audit_origin_requests
        WHERE "attemptedAt" <= (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '24 hours'
        ORDER BY "attemptedAt", id LIMIT ${cap} FOR UPDATE SKIP LOCKED
      )
    `;
    if (deleted < cap) break;
  }
  await db.$executeRaw`
    DELETE FROM site_audit_origin_pacing WHERE origin IN (
      SELECT origin FROM site_audit_origin_pacing
      WHERE "requestAfter" < (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '24 hours'
        AND ("leasedUntil" IS NULL OR "leasedUntil" <= (clock_timestamp() AT TIME ZONE 'UTC'))
      ORDER BY "requestAfter" LIMIT ${cap} FOR UPDATE SKIP LOCKED
    )
  `;
}
