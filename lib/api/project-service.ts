import { prepareResourceCapacity } from "@/lib/capacity/capacity-extension";
import "server-only";

import { normalizeSchedule } from "@/lib/actions/_schedule";
import { writeAudit } from "@/lib/auth/audit";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id";
import { assertEditableDemoAccountMutable } from "@/lib/demo/identity";
import type { Prisma } from "@/lib/generated/prisma/client";
import { ensureProjectSpendingBudget } from "@/lib/metering/project-budget-bootstrap";
import { meteringNamespace } from "@/lib/metering/runtime";
import type { createProjectSchema } from "@/lib/schemas/project";
import type { z } from "zod";
import { projectAuditResource } from "./audit-resources";
import { assertProjectCapacity } from "./resource-limits";

type CreateProjectData = z.infer<typeof createProjectSchema>;

const projectSelect = {
  createdAt: true,
  domain: true,
  id: true,
  isSample: true,
  name: true,
  ownerId: true,
  publicId: true,
  trackingScope: true,
  updatedAt: true,
  writeMode: true,
} as const;

/** Shared capped writer for the UI action and personal-token API. */
export async function createProjectRecord(data: CreateProjectData, ownerId: string) {
  return prisma.$transaction((tx) => createProjectRecordInTransaction(tx, data, ownerId));
}

/** The same capped writer for a caller that owns the surrounding transaction. */
export async function createProjectRecordInTransaction(
  tx: Prisma.TransactionClient,
  data: CreateProjectData,
  ownerId: string,
) {
  await assertEditableDemoAccountMutable(ownerId);
  const schedule = data.defaults ? normalizeSchedule(data.defaults) : null;
  const capacity = await prepareResourceCapacity(tx, {
    ownerId,
    dimensions: ["projects"],
    ...(schedule
      ? {
          cadence: {
            dimension: "scheduleFrequencies" as const,
            after: { ...schedule, enabled: true },
          },
        }
      : {}),
  });
  if (!capacity.enabled) await assertProjectCapacity(tx, ownerId);
  const project = await tx.project.create({
    data: {
      defaults: schedule ? { create: schedule } : undefined,
      domain: data.domain,
      members: { create: { publicId: makePublicId("mbr"), role: "owner", userId: ownerId } },
      name: data.name,
      ownerId,
      // Provider allocations stay null until an explicit allocation change or legacy backfill.
      publicId: makePublicId("prj"),
      trackingScope: data.trackingScope,
      ...(data.domain?.trim()
        ? { overviewSchedule: { create: { siteAuditCadence: "weekly" } } }
        : {}),
    },
    select: projectSelect,
  });

  await ensureProjectSpendingBudget(tx, meteringNamespace(), project.id);

  await writeAudit(
    {
      action: "project.create",
      actorId: ownerId,
      after: projectAuditResource(project),
      projectId: project.id,
      targetId: project.publicId,
      targetType: "project",
    },
    tx,
  );

  await capacity.check();
  return project;
}
