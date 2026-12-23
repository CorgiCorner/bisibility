import "server-only";
import { createHash } from "node:crypto";
import { type ApiAnalyticsIdentity, trackApiEvent } from "@/lib/analytics/api-server";
import { prisma } from "@/lib/db/prisma";
import type { RunFundingMode } from "./wire";

/** The same person always gives the same UUID, so concurrent first questions count once. */
function firstQuestionId(userId: string) {
  const bytes = createHash("sha256").update(`assistant_first_question:${userId}`).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

/** Counts a person's first question from the app. Carries who paid for it, never what was asked. */
export async function trackFirstAppQuestion(
  identity: ApiAnalyticsIdentity | undefined,
  run: { id: string; funding: RunFundingMode },
) {
  if (!identity) return;
  try {
    const earlier = await prisma.assistantAppRun.findFirst({
      select: { runId: true },
      where: { runId: { not: run.id }, userId: identity.userId },
    });
    if (earlier) return;
    await trackApiEvent(
      identity,
      "assistant_first_question",
      { funding: run.funding },
      firstQuestionId(identity.userId),
    );
  } catch {
    // A usage count never changes the stored question.
  }
}
