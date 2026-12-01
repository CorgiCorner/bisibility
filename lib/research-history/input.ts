import { isPublicIdOfType } from "@/lib/db/public-id";
import { z } from "zod";
import { reportHistorySurfaces, researchHistorySurfaces } from "./contract";

const filterSchema = z
  .object({
    facet: z.enum(["device", "engine", "market", "mode", "pinned"]),
    value: z.string().trim().min(1).max(512),
  })
  .strict();

export const historyRequestSchema = z
  .object({
    cursor: z.string().trim().min(1).max(500).nullable(),
    filters: z.array(filterSchema).max(6),
    limit: z.literal(3).optional(),
    projectRef: z.string().refine((value) => isPublicIdOfType(value, "prj")),
    query: z.string().trim().max(500),
  })
  .strict();

export const historyPinSchema = z
  .object({
    itemKey: z.string().trim().min(1).max(200),
    projectRef: z.string().refine((value) => isPublicIdOfType(value, "prj")),
    surface: z.enum(researchHistorySurfaces),
  })
  .strict();

export const storedResearchSchema = z
  .object({
    projectRef: z.string().refine((value) => isPublicIdOfType(value, "prj")),
    requestKey: z.string().trim().min(1).max(200),
  })
  .strict();

const reportSurface = z.enum(reportHistorySurfaces);
export const reportHistoryRequestSchema = historyRequestSchema.extend({ surface: reportSurface });
export const storedReportSchema = storedResearchSchema.omit({ requestKey: true }).extend({
  snapshotId: z.string().trim().min(1).max(200),
  surface: reportSurface,
});
