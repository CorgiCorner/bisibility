import { z } from "zod";

/** Standalone builds expose closed empty schemas for deployment-only acquisition and plan fields. */
export const acquisitionSourceSchema = z.never();
export const acquisitionMediumSchema = z.never();
export const acquisitionCampaignSchema = z.never();
export const billingPlanCodeSchema = z.never();
