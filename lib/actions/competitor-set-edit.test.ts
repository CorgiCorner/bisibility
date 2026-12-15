import { registerCompetitorAuditDeclarations } from "@/lib/auth/audit-field-declarations-competitors";
import {
  type AuditPayloadPolicy,
  sanitizeDeclaredAuditPayload,
} from "@/lib/auth/audit-payload-policy";
import { Prisma } from "@/lib/generated/prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateCompetitorDetails } from "./competitor-set-edit";

const projectId = "prj_aaaaaaaaaaaaaaaaaaaaaaaa";
const competitorId = "cmp_aaaaaaaaaaaaaaaaaaaaaaaa";
const before = {
  aliases: ["Old brand"],
  domain: "old.example.com",
  excludedNames: [] as string[],
  id: "competitor_db",
  label: "Old label",
  publicId: competitorId,
  source: "suggested",
};
const mocks = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    alertRule: { findMany: vi.fn(), updateMany: vi.fn() },
    competitor: { findFirst: vi.fn(), update: vi.fn() },
  };
  return {
    tx,
    transaction: vi.fn(),
    actor: vi.fn(),
    scope: vi.fn(),
    audit: vi.fn(),
    revalidate: vi.fn(),
    revalidateAlerts: vi.fn(),
  };
});
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/auth/audit", () => ({ writeAudit: mocks.audit }));
vi.mock("./_shared", () => ({
  getActionActor: mocks.actor,
  requireProjectScope: mocks.scope,
  parseActionInput: (schema: { parse: (value: unknown) => unknown }, input: unknown) =>
    schema.parse(input),
  revalidateAlertViews: mocks.revalidateAlerts,
  revalidateCompetitorViews: mocks.revalidate,
}));

describe("updateCompetitorDetails", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.actor.mockResolvedValue({ id: "actor_1" });
    mocks.scope.mockResolvedValue({ id: "project_db", publicId: projectId });
    mocks.transaction.mockImplementation((callback) => callback(mocks.tx));
    mocks.tx.$executeRaw.mockResolvedValue(0);
    mocks.tx.$queryRaw.mockResolvedValue([{ id: "competitor_db" }]);
    mocks.tx.competitor.findFirst.mockResolvedValue(before);
    mocks.tx.alertRule.findMany.mockResolvedValue([]);
    mocks.tx.competitor.update.mockImplementation(({ data }) =>
      Promise.resolve({ ...before, ...data }),
    );
  });

  it("normalizes the domain, keeps the identity and market settings, and audits the change atomically", async () => {
    const result = await updateCompetitorDetails({
      projectId,
      competitorId,
      domain: "https://docs.example.com/start",
      aliases: ["New brand"],
    });
    expect(mocks.scope).toHaveBeenCalledWith({ id: "actor_1" }, "update", projectId, {
      type: "competitor",
    });
    expect(mocks.tx.competitor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: "project_db", publicId: competitorId } }),
    );
    expect(mocks.tx.competitor.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "competitor_db" },
        data: {
          aliases: ["New brand"],
          domain: "docs.example.com",
          evidence: Prisma.DbNull,
          source: "manual",
        },
      }),
    );
    expect(mocks.tx.alertRule.findMany).toHaveBeenCalledWith({
      select: { competitorDomain: true, id: true, publicId: true },
      where: {
        competitorDomain: { not: null },
        conditionType: "competitor_overtake",
        projectId: "project_db",
      },
    });
    expect(mocks.tx.alertRule.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: competitorId,
      aliases: ["New brand"],
      domain: "docs.example.com",
      excludedNames: [],
      source: "manual",
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "competitor.details.update",
        projectId: "project_db",
        targetId: competitorId,
        before: {
          aliases: ["Old brand"],
          domain: "old.example.com",
          excludedNames: [],
          id: competitorId,
          source: "suggested",
        },
        after: result,
      }),
      mocks.tx,
    );
    expect(mocks.revalidate).toHaveBeenCalledOnce();
  });

  it("keeps suggestion evidence when editing only aliases and accepts removing all aliases", async () => {
    await updateCompetitorDetails({ projectId, competitorId, domain: before.domain, aliases: [] });
    expect(mocks.tx.competitor.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { domain: before.domain, aliases: [] } }),
    );
    expect(mocks.tx.alertRule.updateMany).not.toHaveBeenCalled();
  });

  it("rejects invalid domains and duplicate aliases before authorization or writes", async () => {
    for (const values of [
      { domain: "invalid", aliases: [] },
      { domain: before.domain, aliases: ["Brand", "brand"] },
    ]) {
      await expect(
        updateCompetitorDetails({ projectId, competitorId, ...values }),
      ).rejects.toThrow();
    }
    expect(mocks.actor).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("stops on a denied update and cannot edit a competitor outside the authorized project", async () => {
    const input = { projectId, competitorId, domain: before.domain, aliases: [] };
    mocks.scope.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(updateCompetitorDetails(input)).rejects.toThrow("Forbidden");
    expect(mocks.transaction).not.toHaveBeenCalled();
    mocks.tx.competitor.findFirst.mockResolvedValueOnce(null);
    await expect(updateCompetitorDetails(input)).rejects.toThrow("Competitor not found.");
    expect(mocks.tx.competitor.update).not.toHaveBeenCalled();
  });

  it("reports a duplicate domain without auditing or revalidating a failed edit", async () => {
    mocks.tx.competitor.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("duplicate", {
        code: "P2002",
        clientVersion: "test",
      }),
    );
    await expect(
      updateCompetitorDetails({ projectId, competitorId, domain: before.domain, aliases: [] }),
    ).rejects.toThrow("This domain is already in your competitors.");
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("rejects updating a competitor to the project's own normalized domain", async () => {
    mocks.scope.mockResolvedValueOnce({
      domain: "https://www.acme.com",
      id: "project_db",
      publicId: projectId,
    });
    await expect(
      updateCompetitorDetails({ projectId, competitorId, domain: "acme.com", aliases: [] }),
    ).rejects.toThrow(/own domain/i);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("persists excludedNames and rejects overlap with aliases", async () => {
    await updateCompetitorDetails({
      projectId,
      competitorId,
      domain: before.domain,
      aliases: ["Alpha"],
      excludedNames: ["Beta"],
    });
    expect(mocks.tx.competitor.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { aliases: ["Alpha"], domain: before.domain, excludedNames: ["Beta"] },
      }),
    );
    await expect(
      updateCompetitorDetails({
        projectId,
        competitorId,
        domain: before.domain,
        aliases: ["Alpha"],
        excludedNames: ["alpha"],
      }),
    ).rejects.toThrow();
  });

  it("rejects excluding the competitor label or domain and catches rename conflicts with stored exclusions", async () => {
    await expect(
      updateCompetitorDetails({
        projectId,
        competitorId,
        domain: before.domain,
        aliases: [],
        excludedNames: ["OLD.example.com"],
      }),
    ).rejects.toThrow(/cannot be excluded/);
    await expect(
      updateCompetitorDetails({
        projectId,
        competitorId,
        domain: before.domain,
        aliases: [],
        excludedNames: ["old label"],
      }),
    ).rejects.toThrow(/cannot be excluded/);
    mocks.tx.competitor.findFirst.mockResolvedValueOnce({
      ...before,
      excludedNames: ["renamed.example.com"],
    });
    await expect(
      updateCompetitorDetails({
        projectId,
        competitorId,
        domain: "renamed.example.com",
        aliases: [],
      }),
    ).rejects.toThrow(/cannot be excluded/);
  });

  it("locks the row, backfills legacy alert payloads, migrates noncanonical overtake alerts on domain rename, audits IDs, and revalidates alerts", async () => {
    const ops: string[] = [];
    mocks.tx.$executeRaw.mockImplementation(async () => {
      ops.push("backfill");
      return 2;
    });
    mocks.tx.alertRule.updateMany.mockImplementation(async () => {
      ops.push("updateMany");
      return { count: 2 };
    });
    mocks.tx.alertRule.findMany.mockResolvedValueOnce([
      { competitorDomain: "https://www.OLD.example.com/pricing", id: "r_1", publicId: "alr_1" },
      { competitorDomain: "old.example.com.", id: "r_2", publicId: "alr_2" },
      { competitorDomain: "*", id: "r_star", publicId: "alr_star" },
      { competitorDomain: "other.example.com", id: "r_other", publicId: "alr_other" },
    ]);
    await updateCompetitorDetails({
      projectId,
      competitorId,
      domain: "docs.example.com",
      aliases: ["New brand"],
    });
    expect(mocks.tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(mocks.tx.$executeRaw).toHaveBeenCalledOnce();
    const sqlArg = mocks.tx.$executeRaw.mock.calls[0]?.[0];
    expect(sqlArg.values).toEqual(["old.example.com", "old.example.com", "r_1", "r_2"]);
    expect(ops).toEqual(["backfill", "updateMany"]);
    expect(mocks.tx.alertRule.updateMany).toHaveBeenCalledWith({
      data: { competitorDomain: "docs.example.com" },
      where: {
        conditionType: "competitor_overtake",
        id: { in: ["r_1", "r_2"] },
        projectId: "project_db",
      },
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        after: expect.objectContaining({ migratedAlertRuleIds: ["alr_1", "alr_2"] }),
      }),
      mocks.tx,
    );
    const policies = new Map<string, AuditPayloadPolicy>();
    registerCompetitorAuditDeclarations((actions, policy) => {
      if (!policy) return;
      for (const action of actions) policies.set(action, policy);
    });
    const auditCall = mocks.audit.mock.calls[0]?.[0];
    expect(
      sanitizeDeclaredAuditPayload(
        auditCall.after,
        policies.get("competitor.details.update")?.after,
      ),
    ).toMatchObject({ migratedAlertRuleIds: ["alr_1", "alr_2"] });
    expect(mocks.revalidateAlerts).toHaveBeenCalledOnce();
  });
});
