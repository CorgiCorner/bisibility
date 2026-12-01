import "server-only";
import { parseCheckAttempts } from "@/lib/checks/attempts";
import { prisma } from "@/lib/db/prisma";
import { isPublicIdOfType } from "@/lib/db/public-id";
import { redactOpsText } from "@/lib/ops/redact-text";
import { SEND_UNCONFIRMED_REASON } from "@/lib/rank-check/runs/contract";
import { authorizeRankReportScope, type RankReportContext } from "./access";
import { RankReportSelectionError } from "./errors";
import type { AttemptDiagnostics } from "./history-contract";
import { rankReportRequestSchema } from "./model";
import { REPORT_READ_TRANSACTION } from "./read-transaction";

function savedDiagnostic(value: string | null) {
  // Legacy errors can include request parameters, response bodies or stack traces after the message.
  const line = value?.split(/\r?\n|\s+Sent parameters:|[<{]/i)[0]?.trim();
  if (!line || /^[a-z0-9_]+$/i.test(line)) return null;
  const message = redactOpsText(
    line
      .replace(/\b(?:Basic|Bearer)\s+[^\s,;]+/gi, "[redacted]")
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"']+/gi, "[redacted URL]"),
    240,
  );
  return {
    message,
    httpStatus: message.match(/\bHTTP(?: status)? ([1-5]\d{2})\b/i)?.[1] ?? null,
    providerStatus: message.match(/\bstatus(?: code)? (\d{5})\b/i)?.[1] ?? null,
  };
}

export async function readAttemptDiagnosticsFor(
  context: RankReportContext,
  input: { projectId: string; keywordId: string; checkId: string },
): Promise<AttemptDiagnostics> {
  if (!isPublicIdOfType(input.checkId, "check")) throw new RankReportSelectionError();
  const now = new Date();
  const request = rankReportRequestSchema.parse({
    projectId: input.projectId,
    selectedIds: [input.keywordId],
    stream: "attempts",
    pageLimit: 1,
    window: { basis: "recorded_at", from: now.toISOString(), to: now.toISOString() },
  });
  return prisma.$transaction(async (tx) => {
    const { project, keywords } = await authorizeRankReportScope(tx, context, request, now);
    const keyword = keywords[0];
    if (!keyword) throw new RankReportSelectionError();
    const runSelect = { publicId: true, deletedAt: true, projectId: true } as const;
    const check = await tx.rankCheck.findFirst({
      where: { publicId: input.checkId, keywordId: keyword.id },
      select: {
        status: true,
        provider: true,
        error: true,
        attempts: true,
        queuedTasks: {
          orderBy: { readOrdinal: "desc" },
          select: { error: true, batch: { select: { provider: true } } },
          where: { keywordId: keyword.id, error: { not: null } },
        },
        run: { select: runSelect },
        runItem: {
          select: { blockedReason: true, keywordId: true, run: { select: runSelect } },
        },
      },
    });
    if (!check) throw new RankReportSelectionError();
    const item =
      check.runItem?.keywordId === keyword.id && check.runItem.run.projectId === project.id
        ? check.runItem
        : null;
    const run = check.run ?? item?.run;
    const runId =
      run?.projectId === project.id && !run.deletedAt && isPublicIdOfType(run.publicId, "rcr")
        ? run.publicId
        : null;
    const failureDetails =
      check.status === "failed"
        ? [
            check.queuedTasks.find(({ batch }) => batch.provider === check.provider)?.error ?? null,
            parseCheckAttempts(check.attempts)
              .reverse()
              .find(
                (attempt) =>
                  attempt.provider === check.provider && attempt.outcome !== "ok" && attempt.detail,
              )?.detail ?? null,
            check.error,
          ]
            .map(savedDiagnostic)
            .filter((detail) => detail !== null)
        : [];
    const diagnostic =
      failureDetails.find(({ httpStatus, providerStatus }) => httpStatus || providerStatus) ??
      failureDetails[0];
    return {
      runId,
      message: diagnostic?.message ?? null,
      httpStatus: diagnostic?.httpStatus ?? null,
      providerStatus: diagnostic?.providerStatus ?? null,
      resultUnconfirmed: item?.blockedReason === SEND_UNCONFIRMED_REASON,
    };
  }, REPORT_READ_TRANSACTION);
}
