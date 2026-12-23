"use server";
import {
  type CapacityFailure,
  capacityActionServer,
  withCapacityFailure,
} from "@/lib/capacity/action";

const createProject = capacityActionServer(createProjectCapacityAction);

import {
  getActionActor,
  parseActionInput,
  requireProjectScope,
  revalidateSettingsViews,
} from "@/lib/actions/_shared";
import {
  completeProjectOnboarding,
  createProject as createProjectCapacityAction,
} from "@/lib/actions/project";
import { reconcileProjectMarkets } from "@/lib/actions/project-markets";
import { readConsentFromCookies, trackServerEvent } from "@/lib/analytics/server";
import { ProjectLimitExceededError } from "@/lib/api/resource-limits";
import { writeAudit } from "@/lib/auth/audit";
import { authorize } from "@/lib/auth/authorize";
import { MAX_PROJECT_MARKETS } from "@/lib/markets/limits";
import { DEFAULT_ONBOARDING_FREQUENCY } from "@/lib/onboarding/defaults";
import type { CreateOnboardingProjectResult } from "@/lib/onboarding/project-update-result";
import { type OnboardingWebsiteInput, onboardingWebsiteSchema } from "@/lib/onboarding/website";
import { websiteProjectIdentity } from "@/lib/onboarding/website.server";
import { canonicalKeySchema } from "@/lib/schemas/keyword";
import { locationLanguage, normalizeCanonicalLocationKey } from "@/lib/serp/location";
import { normalizeProjectTimezone } from "@/lib/settings/timezones";
import { z } from "zod";

const matchingScopeSchema = z.object({
  includeSubdomains: z.coerce.boolean(),
  projectId: z.string().trim().min(1).max(120),
  rootAndWww: z.coerce.boolean(),
  urlPrefix: z.coerce.boolean(),
});

const onboardingMarketsSchema = z.object({
  marketKeys: z.array(canonicalKeySchema).min(1).max(MAX_PROJECT_MARKETS),
  projectId: z.string().trim().min(1).max(120),
});

// The public website schema stays unchanged; the timezone is UI-action plumbing
// only and is normalized server-side before it reaches createProject.
const createOnboardingProjectSchema = onboardingWebsiteSchema.extend({
  /** The screen still has steps to show and completes onboarding itself. */
  deferCompletion: z.boolean().optional(),
  timezone: z.unknown().optional(),
});

export async function deriveOnboardingWebsite(input: OnboardingWebsiteInput) {
  const data = parseActionInput(onboardingWebsiteSchema, input);
  const actor = await getActionActor();
  authorize(actor, "create", { requiredRole: "member", type: "project" });
  return websiteProjectIdentity(data.website);
}

export async function createOnboardingProject(
  input: unknown,
): Promise<CreateOnboardingProjectResult | CapacityFailure> {
  return withCapacityFailure(async () => {
    const data = parseActionInput(createOnboardingProjectSchema, input);
    const actor = await getActionActor();
    const timezone = normalizeProjectTimezone(data.timezone);
    const identity = websiteProjectIdentity(data.website);
    let project: Awaited<ReturnType<typeof createProject>>;
    try {
      project = await createProject({
        ...identity,
        defaults: { frequency: DEFAULT_ONBOARDING_FREQUENCY, timezone },
      });
    } catch (error) {
      if (!(error instanceof ProjectLimitExceededError)) throw error;
      return { ok: false, error: { code: "PROJECT_LIMIT_REACHED", limit: error.limit } };
    }
    if (!data.deferCompletion) await completeProjectOnboarding({ projectId: project.publicId });
    await trackServerEvent("onboarding_project_created", {
      consent: await readConsentFromCookies(),
      userId: actor.id,
      properties: { frequency: DEFAULT_ONBOARDING_FREQUENCY },
    });
    return { ok: true, project: { ...project, timezone } };
  });
}

/** Stores the location-language pairs selected in onboarding's MarketPicker. */
export async function saveOnboardingMarkets(input: unknown) {
  const data = parseActionInput(onboardingMarketsSchema, input);
  const marketKeys = [...new Set(data.marketKeys)];
  const choices = marketKeys.map((canonicalKey) => {
    const { selector } = normalizeCanonicalLocationKey(canonicalKey);
    return {
      canonicalKey,
      countryCode: selector.countryCode,
      kind: selector.cityName
        ? ("city" as const)
        : selector.regionName
          ? ("region" as const)
          : ("country" as const),
      languageCode: locationLanguage(selector.countryCode, selector.languageCode).code,
    };
  });
  await reconcileProjectMarkets({ choices, projectId: data.projectId });
  return { marketKeys };
}

/**
 * Matching scope has no project column yet, so its audit entry is the durable record.
 */
export async function saveMatchingScope(input: unknown) {
  const data = parseActionInput(matchingScopeSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "update", data.projectId, { type: "project" });
  const scope = {
    includeSubdomains: data.includeSubdomains,
    rootAndWww: data.rootAndWww,
    urlPrefix: data.urlPrefix,
  };

  await writeAudit({
    action: "onboarding.matching_scope.set",
    actorId: actor.id,
    after: scope,
    projectId: project.id,
    targetId: project.publicId,
    targetType: "project",
  });
  revalidateSettingsViews();

  return { projectId: project.publicId, scope };
}
