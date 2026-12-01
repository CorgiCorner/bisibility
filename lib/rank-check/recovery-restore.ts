import { recoverySwitches } from "@/lib/provider-evidence/recovery/switches";
import { finalizeRestoredRecovery } from "./recovery-intent-finalization";
import { recoveryResultWriteAllowed } from "./recovery-restore-gate";
import "server-only";
import { requiredPublicAuditId, writeAudit } from "@/lib/auth/audit";
import { deriveCheckAttemptSummary } from "@/lib/checks/attempts";
import type { Prisma } from "@/lib/generated/prisma/client";
import { Prisma as SQL } from "@/lib/generated/prisma/client";
import { recoveryInstance } from "@/lib/metering/recovery/tokens";
import { meteringNamespace } from "@/lib/metering/runtime";
import { persistRankCheckObservation } from "@/lib/observation/persist";
import type { ObservationRunInput } from "@/lib/observation/types";
import {
  ledgerActualCostCents,
  ledgerActualUnits,
  rankCheckLedgerActuals,
} from "@/lib/queries/rank-check-run-accounting";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { resolveSerpDepth } from "@/lib/serp/constants";
import { rankRecoveryContext } from "./recovery-context";
import { decodeRankResult } from "./recovery-evidence";
import { resultRecoveryCutoff } from "./recovery-result-grace";
import { recoverRunItem } from "./recovery-run-item";

export async function restoreRetainedRankResult(
  tx: Prisma.TransactionClient,
  checkId: string,
  actorId: string | null,
  now: Date,
  lease?: { intentId: string; owner: string },
) {
  if (!recoverySwitches().restore) return false;
  await tx.$queryRaw`SELECT id FROM queued_rank_check_tasks WHERE "rankCheckId"=${checkId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM rank_checks WHERE id=${checkId} FOR UPDATE`;
  await tx.$queryRaw`SELECT run.id FROM rank_check_runs run JOIN rank_checks rc ON rc."runId"=run.id
    WHERE rc.id=${checkId} FOR UPDATE OF run`;
  const check = await tx.rankCheck.findUnique({
    where: { id: checkId },
    include: {
      keyword: { include: { locationRef: true, project: true } },
      run: true,
      queuedTasks: { orderBy: { readOrdinal: "asc" } },
      recoveryResult: true,
    },
  });
  if (!check?.recoveryResult) return false;
  if (
    check.recoveryResult.namespace !== meteringNamespace() ||
    check.recoveryResult.instanceId !== recoveryInstance()
  )
    return false;
  if (check.status === "completed") {
    if (check.recoveryResult.schemaVersion === 1)
      await tx.rankCheckResultEvidence.delete({ where: { rankCheckId: checkId } });
    return false;
  }
  const evidence = check.recoveryResult;
  if (evidence.createdAt > resultRecoveryCutoff(now)) return false;
  let blocked: string | null = evidence.expiresAt <= now ? "result_expired" : null;
  if (check.run && (check.run.deletedAt || ["cancelled", "cancelling"].includes(check.run.status)))
    blocked = "project_unavailable";
  const value = decodeRankResult(evidence),
    keyword = check.keyword;
  if (!(await recoveryResultWriteAllowed(tx, checkId, value, now, lease))) return false;
  await tx.$queryRaw`SELECT id FROM keywords WHERE id=${keyword.id} FOR SHARE`;
  await tx.$queryRaw`SELECT id FROM projects WHERE id=${keyword.projectId} FOR SHARE`;
  // Reread after locking: a concurrent keyword edit must not pass an old snapshot.
  const current = await tx.keyword.findUniqueOrThrow({
    where: { id: keyword.id },
    include: { locationRef: true, project: true },
  });
  const context = rankRecoveryContext(
    {
      text: current.text,
      device: current.device,
      domain: trackedProjectDomain(current.project.domain) ?? "",
      location: current.locationRef,
      revision: current.updatedAt,
    },
    resolveSerpDepth(check.requestedDepth ?? undefined),
  );
  const originalFinish =
    value.version === 2 && value.historicalRepair
      ? (check.preRecoveryFinishedAt ?? check.finishedAt)
      : check.preRecoveryFinishedAt;
  if (
    (value.version === 2 &&
      (value.finishedAt !== originalFinish?.toISOString() ||
        value.result.rankCheck.checkedAt !== check.checkedAt.toISOString())) ||
    value.target.keywordId !== check.keywordId ||
    value.target.projectId !== current.projectId ||
    value.result.rankCheck.keywordId !== check.keywordId ||
    context !== value.contextHash ||
    value.result.rankCheck.requestedDepth !== check.requestedDepth
  )
    blocked = "result_context_changed";
  if (current.archivedAt) blocked = "project_unavailable";
  const queuedTask = value.target.queuedTaskId
    ? (check.queuedTasks.find((task) => task.id === value.target.queuedTaskId) ?? null)
    : (check.queuedTasks[0] ?? null);
  if (value.target.queuedTaskId && queuedTask?.id !== value.target.queuedTaskId)
    blocked = "result_context_changed";
  if (queuedTask?.persistenceLeaseExpiresAt && queuedTask.persistenceLeaseExpiresAt > now)
    blocked = "already_claimed";
  if (blocked === "already_claimed") return false;
  if (blocked) {
    await tx.rankCheckResultEvidence.update({
      where: { rankCheckId: checkId },
      data: { blockedCode: blocked },
    });
    return false;
  }
  const result = value.result.rankCheck;
  const actuals = (await rankCheckLedgerActuals(current.projectId, [checkId], tx)).get(checkId);
  const costCents = ledgerActualCostCents(actuals, null),
    units = ledgerActualUnits(actuals, null, result.provider);
  await tx.rankCheck.update({
    where: { id: checkId },
    data: {
      recoveryRestoredAt: now,
      position: result.position,
      previousPosition: result.previousPosition,
      rankingUrl: result.rankingUrl,
      provider: result.provider,
      checkedAt: value.version === 2 ? check.checkedAt : new Date(result.checkedAt),
      requestedDepth: result.requestedDepth,
      normalizationVersion: result.normalizationVersion,
      organicRanks: (result.organicRanks as Prisma.InputJsonValue) ?? SQL.DbNull,
      raw: (result.raw as Prisma.InputJsonValue) ?? SQL.JsonNull,
      expectedUrlAtCheck: value.target.expectedUrlAtCheck,
      ...deriveCheckAttemptSummary(value.target.attempts, result.provider, "completed"),
      attempts: value.target.attempts,
      billingUnits: units !== null && Number.isInteger(units) ? units : null,
      costCents,
      estimatedCostCents: null,
      status: "completed",
      error: null,
      errorCode: null,
      ...(value.version === 2 && value.historicalRepair ? { comparisonAllowed: false } : {}),
      deferredReason: null,
      finishedAt: check.preRecoveryFinishedAt ?? check.finishedAt ?? undefined,
    },
  });
  if (result.observation) {
    const observation = result.observation as ObservationRunInput;
    await persistRankCheckObservation(
      tx,
      { ...observation, executedAt: new Date(observation.executedAt) },
      current.projectId,
      checkId,
      value.result.definitionBindingId,
    );
  }
  if (queuedTask)
    await tx.queuedRankCheckTask.update({
      where: { id: queuedTask.id },
      data: { state: "completed", persistenceLeaseOwner: null, persistenceLeaseExpiresAt: null },
    });
  await recoverRunItem(tx, checkId, now, check.preRecoveryFinishedAt ?? undefined);
  await writeAudit(
    {
      action: "rank_check.recovered",
      actorId,
      projectId: current.projectId,
      targetType: "rank_check",
      targetId: requiredPublicAuditId(check.publicId, "check", "Rank-check"),
      after: {
        keywordId: current.publicId,
        provider: result.provider,
        status: "completed",
        checkedAt: result.checkedAt,
      },
      before: { status: check.status },
    },
    tx,
  );
  await tx.rankCheckResultEvidence.delete({ where: { rankCheckId: checkId } });
  // Historical repair must not refresh incidents or send mail for an old check.
  if (!(value.version === 2 && value.historicalRepair)) await finalizeRestoredRecovery(tx, value);
  return true;
}
