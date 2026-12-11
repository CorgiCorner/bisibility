import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  DEFAULT_OVERVIEW_REFRESH_POLICY,
  type OverviewRefreshPolicy,
  overviewRefreshPolicySchema,
} from "./schema";

export const OVERVIEW_REFRESH_POLICY_KEY = "overviewRefresh.policy";

export async function readOverviewRefreshPolicy(
  db: Prisma.TransactionClient = prisma,
): Promise<OverviewRefreshPolicy> {
  try {
    const row = await db.instanceSetting.findUnique({
      where: { key: OVERVIEW_REFRESH_POLICY_KEY },
      select: { value: true },
    });
    if (!row?.value) return DEFAULT_OVERVIEW_REFRESH_POLICY;
    const parsed = overviewRefreshPolicySchema.safeParse(JSON.parse(row.value));
    return parsed.success ? parsed.data : DEFAULT_OVERVIEW_REFRESH_POLICY;
  } catch {
    return DEFAULT_OVERVIEW_REFRESH_POLICY;
  }
}

export async function writeOverviewRefreshPolicy(
  policy: OverviewRefreshPolicy,
  tx: Prisma.TransactionClient = prisma,
): Promise<OverviewRefreshPolicy> {
  const validated = overviewRefreshPolicySchema.parse(policy);
  const value = JSON.stringify(validated);
  await tx.instanceSetting.upsert({
    create: { key: OVERVIEW_REFRESH_POLICY_KEY, value },
    update: { value },
    where: { key: OVERVIEW_REFRESH_POLICY_KEY },
  });
  return validated;
}
