import "server-only";
import { AuthorizationError } from "@/lib/auth/authorize";
import { ProjectReadOnlyError } from "@/lib/deployment/project-write-mode";
import { LocalMonitorConflictError } from "@/lib/local-monitor-store/model";
import type { LocalStoreContext, LocalTransaction } from "@/lib/local-monitoring-store/context";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { PreviewTokenError } from "@/lib/rank-check/runs/preview-token";
import { z } from "zod";
import { approveRecurringMonitor } from "./approve";
import { pauseRecurringMonitor, restoreRecurringMonitor } from "./pause";
import { previewRecurringMonitor } from "./preview";

function failure(error: unknown) {
  if (isActivationRequiredError(error))
    return { kind: "unavailable" as const, reason: error.reason };
  if (error instanceof AuthorizationError || error instanceof ProjectReadOnlyError)
    return { kind: "forbidden" as const };
  if (error instanceof LocalMonitorConflictError) return { kind: "conflict" as const };
  if (
    error instanceof z.ZodError ||
    error instanceof PreviewTokenError ||
    error instanceof RangeError
  )
    return { kind: "invalid" as const };
  throw error;
}
export async function previewRecurringFor(input: unknown, context: LocalStoreContext) {
  try {
    return await previewRecurringMonitor(input, context);
  } catch (error) {
    return failure(error);
  }
}
export async function approveRecurringFor(input: unknown, context: LocalStoreContext) {
  try {
    const result = await approveRecurringMonitor(input, context);
    return { kind: "saved" as const, ...result };
  } catch (error) {
    return failure(error);
  }
}
export async function pauseRecurringFor(
  input: unknown,
  context: LocalStoreContext,
  tx?: LocalTransaction,
) {
  try {
    const result = await pauseRecurringMonitor(input, context, undefined, tx);
    return { kind: "saved" as const, ...result };
  } catch (error) {
    return failure(error);
  }
}
export async function restoreRecurringFor(
  input: unknown,
  context: LocalStoreContext,
  tx?: LocalTransaction,
) {
  try {
    const result = await restoreRecurringMonitor(input, context, undefined, tx);
    return { kind: "saved" as const, ...result };
  } catch (error) {
    return failure(error);
  }
}
