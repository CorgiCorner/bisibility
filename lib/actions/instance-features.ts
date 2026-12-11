"use server";

import { writeAudit } from "@/lib/auth/audit";
import { getInstanceAdminSession } from "@/lib/auth/instance-admin";
import { PROJECT_SEO_CHALLENGE_SETTING } from "@/lib/challenge-report/feature";
import { prisma } from "@/lib/db/prisma";
import { readDemoConfig } from "@/lib/demo/config";
import {
  OVERVIEW_REFRESH_POLICY_KEY,
  readOverviewRefreshPolicy,
  writeOverviewRefreshPolicy,
} from "@/lib/project-overview-refresh/policy";
import {
  type OverviewRefreshPolicy,
  overviewRefreshPolicySchema,
} from "@/lib/project-overview-refresh/schema";
import { onDomainVerificationSettingChanged } from "@/lib/rank-check/first-check-offer-extension";
import { revalidatePath } from "next/cache";

const DOMAIN_VERIFICATION_SETTING = "domainVerification.enabled";

export async function setProjectSeoChallengeEnabled(enabled: boolean) {
  const session = await getInstanceAdminSession();
  if (!session || typeof enabled !== "boolean" || readDemoConfig().kind !== "disabled") {
    return { ok: false } as const;
  }
  const key = PROJECT_SEO_CHALLENGE_SETTING;
  const value = String(enabled);
  await prisma.$transaction(async (transaction) => {
    await transaction.instanceSetting.upsert({
      create: { key, value },
      update: { value },
      where: { key },
    });
    await writeAudit(
      {
        action: "instance_admin.project_seo_challenge.set",
        actorId: session.user.id,
        after: { enabled },
        targetId: key,
        targetType: "instance_ops",
      },
      transaction,
    );
  });
  revalidatePath("/app", "layout");
  return { ok: true, enabled } as const;
}

export async function setDomainVerificationEnabled(enabled: boolean) {
  const session = await getInstanceAdminSession();
  if (!session || typeof enabled !== "boolean" || readDemoConfig().kind !== "disabled") {
    return { ok: false } as const;
  }
  const key = DOMAIN_VERIFICATION_SETTING;
  const value = enabled ? "1" : "0";
  await prisma.$transaction(async (transaction) => {
    await transaction.instanceSetting.upsert({
      create: { key, value },
      update: { value },
      where: { key },
    });
    await writeAudit(
      {
        action: "instance_admin.domain_verification.set",
        actorId: session.user.id,
        after: { enabled },
        targetId: key,
        targetType: "instance_ops",
      },
      transaction,
    );
  });
  onDomainVerificationSettingChanged();
  revalidatePath("/app", "layout");
  return { ok: true, enabled } as const;
}

export async function saveOverviewRefreshPolicy(input: OverviewRefreshPolicy) {
  const session = await getInstanceAdminSession();
  const parsed = overviewRefreshPolicySchema.safeParse(input);
  if (!session || !parsed.success || readDemoConfig().kind !== "disabled") {
    return { ok: false } as const;
  }
  const before = await readOverviewRefreshPolicy();
  const policy = await prisma.$transaction(async (transaction) => {
    const saved = await writeOverviewRefreshPolicy(parsed.data, transaction);
    await writeAudit(
      {
        action: "instance_admin.overview_refresh_policy.set",
        actorId: session.user.id,
        before,
        after: saved,
        targetId: OVERVIEW_REFRESH_POLICY_KEY,
        targetType: "instance_ops",
      },
      transaction,
    );
    return saved;
  });
  revalidatePath("/app", "layout");
  return { ok: true, policy } as const;
}
