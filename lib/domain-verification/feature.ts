import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

export async function domainVerificationEnabled(db: Prisma.TransactionClient = prisma) {
  const setting = await db.instanceSetting.findUnique({
    where: { key: "domainVerification.enabled" },
    select: { value: true },
  });
  return setting?.value === "1";
}
