import type { Prisma } from "@/lib/generated/prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  audit: vi.fn(),
  milestone: vi.fn(),
  snapshot: vi.fn().mockResolvedValue({ status: "skipped" }),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  after: (task: () => void) => {
    task();
  },
}));
vi.mock("@/lib/auth/audit", () => ({ writeAudit: mocks.audit }));
vi.mock("@/lib/activity/account-milestone-extension", () => ({
  recordDomainVerifiedMilestone: mocks.milestone,
}));
vi.mock("@/lib/operations/verified-domain-snapshot-extension", () => ({
  ensureVerifiedDomainOverviewSnapshot: mocks.snapshot,
}));

import {
  notifySearchConsoleDomainVerified,
  syncSearchConsoleDomainVerification,
} from "./sync-search-console";

function makeTx(options?: {
  enabled?: string | null;
  domain?: string;
  existing?: Record<string, unknown> | null;
}) {
  const upsert = vi.fn().mockResolvedValue(undefined);
  const tx = {
    instanceSetting: {
      findUnique: vi
        .fn()
        .mockResolvedValue(options?.enabled === null ? null : { value: options?.enabled ?? "1" }),
    },
    project: {
      findUnique: vi.fn().mockResolvedValue({
        domain: options?.domain ?? "example.com",
        publicId: "prj_test",
        ownerId: "user_owner",
      }),
    },
    projectDomainVerification: {
      findUnique: vi.fn().mockResolvedValue(options?.existing ?? null),
      upsert,
    },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, upsert };
}

describe("syncSearchConsoleDomainVerification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("never grants automatic domain verification from a creator property", async () => {
    const { tx, upsert } = makeTx();
    await expect(
      syncSearchConsoleDomainVerification(tx, {
        projectId: "proj_internal",
        actorId: "user_actor",
        permissionLevel: "siteOwner",
        propertyKey: "sc-creator-profile:example.com/@Creator",
      }),
    ).resolves.toMatchObject({ verified: false });
    expect(upsert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("grants domain verification and writes audit when GSC property matches project domain", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const { tx, upsert } = makeTx();

    const result = await syncSearchConsoleDomainVerification(tx, {
      projectId: "proj_internal",
      actorId: "user_actor",
      propertyKey: "sc-domain:example.com",
      permissionLevel: "siteOwner",
      now,
    });

    expect(result).toEqual({
      projectId: "proj_internal",
      verified: true,
      ownerId: "user_owner",
      at: now,
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId_domain: { projectId: "proj_internal", domain: "example.com" } },
        create: expect.objectContaining({
          method: "search_console",
          proofScope: "domain",
          verifiedAt: now,
        }),
      }),
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project.domain_verification.grant",
        actorId: "user_actor",
        targetId: "prj_test",
      }),
      tx,
    );

    notifySearchConsoleDomainVerified(result);
    expect(mocks.milestone).toHaveBeenCalledWith({
      userId: "user_owner",
      method: "search_console",
      at: now,
    });
    expect(mocks.snapshot).toHaveBeenCalledWith({
      projectId: "proj_internal",
      method: "search_console",
      now,
    });
  });

  it("skips verification without writing when GSC property does not match", async () => {
    const { tx, upsert } = makeTx({ domain: "example.com" });

    const result = await syncSearchConsoleDomainVerification(tx, {
      projectId: "proj_internal",
      actorId: "user_actor",
      propertyKey: "https://other.com/",
      permissionLevel: "siteOwner",
    });

    expect(result.verified).toBe(false);
    expect(result.ownerId).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("skips when domain verification feature flag is disabled", async () => {
    const { tx, upsert } = makeTx({ enabled: "0" });

    const result = await syncSearchConsoleDomainVerification(tx, {
      projectId: "proj_internal",
      actorId: "user_actor",
      propertyKey: "sc-domain:example.com",
    });

    expect(result.verified).toBe(false);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("does not duplicate grant audit when an active domain proof already exists", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const recent = new Date("2026-12-08T11:00:00Z");
    const { tx, upsert } = makeTx({
      existing: {
        domain: "example.com",
        method: "search_console",
        proofScope: "domain",
        token: "tok_existing",
        issuedAt: recent,
        lastCheckedAt: recent,
        lastCheckResult: "verified",
        verifiedAt: recent,
        revokedAt: null,
        failures: 0,
      },
    });

    const result = await syncSearchConsoleDomainVerification(tx, {
      projectId: "proj_internal",
      actorId: "user_actor",
      propertyKey: "sc-domain:example.com",
      permissionLevel: "siteOwner",
      now,
    });

    expect(result).toEqual({ projectId: "proj_internal", verified: true, ownerId: null, at: now });
    expect(upsert).toHaveBeenCalledOnce();
    expect(mocks.audit).not.toHaveBeenCalled();

    notifySearchConsoleDomainVerified(result);
    expect(mocks.milestone).not.toHaveBeenCalled();
  });
});
