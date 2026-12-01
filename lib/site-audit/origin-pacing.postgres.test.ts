import { closeoutPostgresFixture } from "@/lib/metering/history-closeout/postgres.test-fixture";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  delaySiteAuditOrigin,
  releaseSiteAuditOrigin,
  reserveSiteAuditOrigin,
} from "./origin-pacing";
import {
  pruneSiteAuditOriginWindows,
  recordUnverifiedOriginRequest,
  siteAuditNetworkTransport,
} from "./origin-window";
import { urlHash } from "./target";

describe("shared Site Audit origin pacing", () => {
  let fixture: Awaited<ReturnType<typeof closeoutPostgresFixture>>;
  beforeAll(async () => {
    fixture = await closeoutPostgresFixture();
  }, 180_000);
  afterAll(async () => {
    await fixture?.close();
  });

  it("admits one contender per origin while another origin can run", async () => {
    const { db } = fixture;
    const origin = "https://concurrent.example";
    const slots = await Promise.all(
      Array.from({ length: 8 }, (_, i) => reserveSiteAuditOrigin(db, origin, `token-${i}`)),
    );
    expect(slots.filter(Boolean)).toHaveLength(1);
    await expect(reserveSiteAuditOrigin(db, "https://other.example", "other")).resolves.toBe(true);
    await delaySiteAuditOrigin(db, origin, 120_000);
    await releaseSiteAuditOrigin(db, origin, `token-${slots.indexOf(true)}`);
    await expect(reserveSiteAuditOrigin(db, origin, "too-early")).resolves.toBe(false);
    const [cooldown] = await db.$queryRaw<{ seconds: number }[]>`
      SELECT extract(epoch FROM ("requestAfter" - (clock_timestamp() AT TIME ZONE 'UTC')))::int AS seconds
      FROM site_audit_origin_pacing WHERE origin = ${origin}
    `;
    expect(cooldown.seconds).toBeGreaterThan(115);
  });

  it("recovers an expired holder while fencing a late release", async () => {
    const { db } = fixture;
    const origin = "https://expired.example";
    await expect(reserveSiteAuditOrigin(db, origin, "old")).resolves.toBe(true);
    await db.$executeRaw`
      UPDATE site_audit_origin_pacing SET "requestAfter" = (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '16 seconds',
        "leasedUntil" = (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '1 second' WHERE origin = ${origin}
    `;
    await expect(reserveSiteAuditOrigin(db, origin, "current")).resolves.toBe(true);
    await delaySiteAuditOrigin(db, origin, 120_000);
    await releaseSiteAuditOrigin(db, origin, "old");
    const [holder] = await db.$queryRaw<{ token: string }[]>`
      SELECT token FROM site_audit_origin_pacing WHERE origin = ${origin}
    `;
    expect(holder.token).toBe("current");
    await releaseSiteAuditOrigin(db, origin, "current");
    const [cooled] = await db.$queryRaw<{ pending: boolean }[]>`
      SELECT "requestAfter" > (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '115 seconds' AS pending
      FROM site_audit_origin_pacing WHERE origin = ${origin}
    `;
    expect(cooled.pending).toBe(true);
  });

  it("shares the unverified rolling window across apex, www, and schemes", async () => {
    const { db } = fixture;
    const key = urlHash("example.com");
    await db.$executeRaw`
      INSERT INTO site_audit_origin_requests ("domainKey", "attemptedAt")
      SELECT ${key}, (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '1 hour'
      FROM generate_series(1, 999)
    `;
    await db.$executeRaw`
      INSERT INTO site_audit_origin_requests ("domainKey", "attemptedAt")
      VALUES (${key}, (clock_timestamp() AT TIME ZONE 'UTC') - INTERVAL '24 hours 1 minute')
    `;
    const competitors = await Promise.allSettled([
      recordUnverifiedOriginRequest(db, new URL("http://www.example.com/")),
      recordUnverifiedOriginRequest(db, new URL("https://example.com/")),
    ]);
    expect(competitors.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(competitors.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { stopReason: "unverified_origin_window" },
    });
    await expect(
      recordUnverifiedOriginRequest(db, new URL("https://unrelated.example.org/")),
    ).resolves.toBeUndefined();
    await pruneSiteAuditOriginWindows(db);
    const [remaining] = await db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int FROM site_audit_origin_requests WHERE "domainKey" = ${key}
    `;
    expect(remaining.count).toBe(1000);
  });

  it("exempts only the actual host covered by fresh proof", async () => {
    const { db } = fixture;
    const domain = "example.net";
    await db.project.update({ where: { id: "normal" }, data: { domain } });
    await db.instanceSetting.upsert({
      where: { key: "domainVerification.enabled" },
      create: { key: "domainVerification.enabled", value: "1" },
      update: { value: "1" },
    });
    await db.projectDomainVerification.create({
      data: {
        projectId: "normal",
        domain,
        method: "dns_txt",
        token: "fixture-token",
        verifiedAt: new Date(),
        proofScope: `host:${domain}`,
      },
    });
    async function send(url: URL) {
      const transport = siteAuditNetworkTransport(db, "normal");
      const permit = await transport.reserveRequest?.({
        url,
        deadline: Date.now() + 5_000,
        signal: AbortSignal.timeout(5_000),
      });
      await permit?.beforeSend?.();
      await permit?.release();
    }
    await send(new URL(`https://${domain}/`));
    await send(new URL(`https://www.${domain}/`));
    await db.projectDomainVerification.update({
      where: { projectId_domain: { projectId: "normal", domain } },
      data: { verifiedAt: new Date(Date.now() - 96 * 3_600_000) },
    });
    await send(new URL(`http://${domain}/`));
    const [used] = await db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int FROM site_audit_origin_requests WHERE "domainKey" = ${urlHash(domain)}
    `;
    expect(used.count).toBe(2);
  });
});
