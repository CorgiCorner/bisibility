import "server-only";
import { prisma } from "@/lib/db/prisma";
import { type DeferralReasonCode, deferralReasonCode } from "@/lib/rank-check/deferral-reason";

export async function rankRunDeferralReasons(projectId: string, runIds: readonly string[]) {
  if (!runIds.length) return new Map<string, DeferralReasonCode[]>();
  const checks = await prisma.rankCheck.findMany({
    where: {
      status: "deferred",
      run: { projectId, publicId: { in: [...runIds] }, deletedAt: null },
    },
    distinct: ["runId", "deferredReason"],
    select: { deferredReason: true, run: { select: { publicId: true } } },
  });
  const result = new Map<string, DeferralReasonCode[]>();
  for (const check of checks) {
    if (!check.run) continue;
    const reasons = result.get(check.run.publicId) ?? [];
    const reason = deferralReasonCode(check.deferredReason);
    if (!reasons.includes(reason)) reasons.push(reason);
    result.set(check.run.publicId, reasons);
  }
  return result;
}

export type RankRunFailureReason = {
  code: string;
  count: number;
};

export async function rankRunFailureReasons(projectId: string, runIds: readonly string[]) {
  const result = new Map<string, RankRunFailureReason[]>();
  if (!runIds.length) return result;
  const items = await prisma.rankCheckRunItem.findMany({
    where: {
      status: { in: ["failed", "blocked"] },
      run: { projectId, publicId: { in: [...runIds] }, deletedAt: null },
    },
    select: {
      status: true,
      blockedReason: true,
      rankCheck: { select: { errorCode: true } },
      run: { select: { publicId: true } },
    },
  });
  if (!Array.isArray(items)) return result;
  const byRun = new Map<string, Map<string, number>>();
  for (const item of items) {
    const publicId = item.run?.publicId;
    if (!publicId) continue;
    const code =
      item.status === "failed"
        ? (item.rankCheck?.errorCode ?? item.blockedReason ?? "unknown_error")
        : (item.blockedReason ?? item.rankCheck?.errorCode ?? "blocked");
    const counts = byRun.get(publicId) ?? new Map<string, number>();
    counts.set(code, (counts.get(code) ?? 0) + 1);
    byRun.set(publicId, counts);
  }
  for (const [publicId, counts] of byRun) {
    result.set(
      publicId,
      [...counts.entries()]
        .map(([code, count]) => ({ code, count }))
        .sort((left, right) => right.count - left.count || left.code.localeCompare(right.code)),
    );
  }
  return result;
}
