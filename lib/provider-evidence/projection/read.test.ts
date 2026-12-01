import type { Prisma } from "@/lib/generated/prisma/client";
import { describe, expect, it, vi } from "vitest";
import { readCheckEvidence } from "./read";

vi.mock("server-only", () => ({}));
describe("DM-15 batched projection reader", () => {
  it("skips recovery reads for legacy checks without a provider identity", async () => {
    const checks = Array.from({ length: 50 }, (_, i) => ({
      id: `internal-${i}`,
      publicId: `check-${i}`,
      status: "failed",
      provider: "fixture",
      checkedAt: new Date("2026-10-23T06:00:00Z"),
      recoveryRestoredAt: null,
      recoveryProvenance: null,
      partialEvidence: [],
    }));
    const db = {
      rankCheck: { findMany: vi.fn(async () => checks) },
      providerDispatchIdentity: { findMany: vi.fn(async () => []) },
      providerRecoveryCandidate: { findMany: vi.fn(async () => []) },
    };
    const result = await readCheckEvidence(
      "authorized-project",
      { checkIds: checks.map((check) => check.publicId) },
      db as unknown as Prisma.TransactionClient,
    );
    expect(result.size).toBe(50);
    expect([...result.values()].every((value) => value === null)).toBe(true);
    expect(db.rankCheck.findMany).toHaveBeenCalledOnce();
    expect(db.providerDispatchIdentity.findMany).toHaveBeenCalledOnce();
    expect(db.providerRecoveryCandidate.findMany).not.toHaveBeenCalled();
    expect(db.providerDispatchIdentity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          projectId: "authorized-project",
          rankCheckId: { in: checks.map((check) => check.id) },
        },
      }),
    );
  });
});
