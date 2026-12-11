import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";

export type FirstCheckFreeOfferPlan = {
  available: boolean;
  canLaunchNow: boolean;
  domainVerified: boolean;
  maxKeywords: number;
  cappedKeywordCount: number;
  depth: 10;
  priority: "normal";
  costCents: 0;
};

export async function resolveFirstCheckOfferPlan(
  _projectId: string,
): Promise<FirstCheckFreeOfferPlan | null> {
  return null;
}

export async function resolveRankRunQueuePriorityOverride(
  _tx: Prisma.TransactionClient,
  _runId: string | null | undefined,
): Promise<"normal" | null> {
  return null;
}

export async function onRankCheckRunFinalized(
  _tx: Prisma.TransactionClient,
  _runId: string,
  _now: Date,
): Promise<void> {}

export function onDomainVerificationSettingChanged(): void {}
