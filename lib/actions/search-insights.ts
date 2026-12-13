"use server";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { ACTIVATION_REQUIRED_DETAIL } from "@/lib/api/responses";
import { withCapacityFailure } from "@/lib/capacity/action";
import { prisma } from "@/lib/db/prisma";
import type { GooglePropertyFailure } from "@/lib/integrations/google-property-failure";
import type { GooglePropertyOption } from "@/lib/integrations/types";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import {
  loadStoredGoogleProperties,
  saveStoredGoogleProperty,
} from "@/lib/providers/analytics/google-stored-property";
import { asProjectRef, searchConsolePath } from "@/lib/routing/app-path";
import { projectRunsPath } from "@/lib/routing/project-runs-path";
import { dateKey } from "@/lib/search-insights/dates";
import { searchInsightsPropertyKey } from "@/lib/search-insights/keys";
import type { SearchInsightsProperty } from "@/lib/search-insights/queries/context";
import { loadSearchInsightsScope } from "@/lib/search-insights/queries/context";
import {
  PROPERTY_KIND_LABELS,
  propertyDisplayName,
  searchInsightsProperty,
} from "@/lib/search-insights/queries/context-model";
import {
  getSearchInsightsQueryCsv,
  type SearchInsightsCsv,
} from "@/lib/search-insights/queries/query-export";
import { requestSearchInsightsSync } from "@/lib/search-insights/sync/sync-now";
import { transitionExactSearchImport } from "@/lib/search-insights/sync/user-pause-control";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActionActor, parseActionInput, requireProjectScope } from "./_shared";

const MODULE_ROUTE = searchConsolePath(asProjectRef("[project]"));
const RUNS_ROUTE = projectRunsPath(asProjectRef("[project]"));
const SOURCE = "gsc";

const projectSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
});
const selectPropertySchema = projectSchema.extend({
  property: z.string().trim().min(1).max(300),
});
const transitionSchema = projectSchema.extend({
  importId: z.string().trim().min(1).max(120),
  property: z.string().trim().min(1).max(300),
  transition: z.enum(["pause", "resume", "retry"]),
});
const exportSchema = projectSchema.extend({
  period: z.string().trim().max(8).optional(),
});
const importFactsSchema = projectSchema.extend({
  property: z.string().trim().min(1).max(300).optional(),
});

export type SearchInsightsPropertyOption = SearchInsightsProperty & {
  permissionLevel: string;
};

export type ArchivedSearchInsightsProperty = SearchInsightsProperty & {
  lastSyncedDate: string;
};

export type SearchInsightsPropertiesResult = {
  reason?: "activation_required";
  failure?: GooglePropertyFailure;
  archived: readonly ArchivedSearchInsightsProperty[];
  error?: string;
  properties: readonly SearchInsightsPropertyOption[];
  requiresReauth?: boolean;
  selected?: string;
};

// The stored option label already embeds the property type, and the picker renders that type as
// its own pill, so the option is rebuilt from `kind` instead of reusing the composed label.
function propertyOption(option: GooglePropertyOption): SearchInsightsPropertyOption {
  const kind = option.kind === "ga4" ? "url-prefix" : option.kind;
  return {
    displayName: kind === "platform" ? option.label : propertyDisplayName(option.value),
    kind,
    kindLabel: PROPERTY_KIND_LABELS[kind],
    permissionLevel: option.permissionLevel,
    value: option.value,
  };
}

export async function loadSearchInsightsProperties(
  input: unknown,
): Promise<SearchInsightsPropertiesResult> {
  const data = parseActionInput(projectSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "manage", data.projectId, {
    type: "provider_connection",
  });
  const setup = await loadStoredGoogleProperties({ projectId: project.id, provider: SOURCE });
  const activeProperty = setup.preferredProperty
    ? searchInsightsPropertyKey(setup.preferredProperty)
    : null;
  if (activeProperty) {
    await prisma.$transaction(async (tx) => {
      await tx.searchInsightsPropertyRegistry.updateMany({
        data: { archivedAt: new Date(), status: "archived" },
        where: { projectId: project.id, status: "active", propertyKey: { not: activeProperty } },
      });
      await tx.searchInsightsPropertyRegistry.upsert({
        create: { projectId: project.id, propertyKey: activeProperty, status: "active" },
        update: { archivedAt: null, status: "active" },
        where: { projectId_propertyKey: { projectId: project.id, propertyKey: activeProperty } },
      });
    });
  }
  const archivedRows = await prisma.searchInsightsPropertyRegistry.findMany({
    select: { propertyKey: true },
    where: { projectId: project.id, status: "archived" },
  });
  const archived = await Promise.all(
    archivedRows.map(async (row) => {
      const partition = await prisma.searchAnalyticsSyncPartition.findFirst({
        orderBy: { date: "desc" },
        select: { date: true },
        where: { projectId: project.id, property: row.propertyKey, source: SOURCE },
      });
      const property = searchInsightsProperty(row.propertyKey);
      return property && partition
        ? { ...property, lastSyncedDate: dateKey(partition.date) }
        : null;
    }),
  );
  return {
    archived: archived.filter((property) => property !== null),
    ...(setup.error ? { error: setup.error } : {}),
    ...(setup.failure ? { failure: setup.failure } : {}),
    ...(setup.reason ? { reason: setup.reason } : {}),
    properties: setup.properties.map((option) => propertyOption(option)),
    ...(setup.requiresReauth ? { requiresReauth: true } : {}),
    ...(setup.preferredProperty ? { selected: setup.preferredProperty } : {}),
  };
}

export async function selectSearchInsightsProperty(input: unknown) {
  return withCapacityFailure(async () => {
    const data = parseActionInput(selectPropertySchema, input);
    const actor = await getActionActor();
    const project = await requireProjectScope(actor, "manage", data.projectId, {
      type: "provider_connection",
    });
    const result = await saveStoredGoogleProperty(
      {
        actorId: actor.id,
        projectId: project.id,
        property: data.property,
        provider: SOURCE,
      },
      () => recordAppAction(actor),
    );
    if (result.status !== "failed") revalidatePath(MODULE_ROUTE, "page");

    return result;
  });
}

export async function syncSearchInsightsNow(input: unknown) {
  const data = parseActionInput(projectSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "update", data.projectId, { type: "project" });
  const result = await requestSearchInsightsSync({ actorId: actor.id, projectId: project.id });
  if (result.status === "queued") recordAppAction(actor);
  if (result.status === "queued") revalidatePath(MODULE_ROUTE, "page");

  return result;
}

/** Read-authorized transport for modal consumers; selector work stays in the query layer. */
export async function loadSearchInsightsImportFacts(input: unknown) {
  const data = parseActionInput(importFactsSchema, input);
  const scope = await loadSearchInsightsScope(data.projectId, { property: data.property });
  return scope.importFacts;
}

export type SearchImportActionResult =
  | { ok: true; state: string }
  | { message: string; ok: false; reason?: "activation_required" };

const transitionFailure = (transition: "pause" | "resume" | "retry") =>
  `Search data sync could not be ${transition === "retry" ? "retried" : `${transition}d`}. Refresh the page and try again.`;

async function runSearchImportTransition(
  input: unknown,
  expected: "pause" | "resume" | "retry",
): Promise<SearchImportActionResult> {
  const parsed = transitionSchema.safeParse(input);
  if (!parsed.success || parsed.data.transition !== expected) {
    return { message: transitionFailure(expected), ok: false };
  }
  const data = parsed.data;
  try {
    const actor = await getActionActor();
    const project = await requireProjectScope(actor, "update", data.projectId, { type: "project" });
    const result = await transitionExactSearchImport({
      actorId: actor.id,
      importId: data.importId,
      projectId: project.id,
      property: data.property,
      transition: expected,
    });
    if (!result.changed) return { message: transitionFailure(expected), ok: false };
    recordAppAction(actor);
    revalidatePath(MODULE_ROUTE, "page");
    revalidatePath(RUNS_ROUTE, "page");
    revalidatePath("/api/operations");

    return { ok: true, state: result.state };
  } catch (error) {
    if (isActivationRequiredError(error))
      return { message: ACTIVATION_REQUIRED_DETAIL, ok: false, reason: error.reason };
    console.error("[search-insights] import control transition failed", {
      error,
      projectId: data.projectId,
      transition: expected,
    });
    return { message: transitionFailure(expected), ok: false };
  }
}

export async function pauseSearchInsightsImport(input: unknown) {
  return await runSearchImportTransition(input, "pause");
}
export async function resumeSearchInsightsImport(input: unknown) {
  return await runSearchImportTransition(input, "resume");
}
export async function retrySearchInsightsImport(input: unknown) {
  return await runSearchImportTransition(input, "retry");
}

export async function exportSearchInsightsCsv(input: unknown): Promise<SearchInsightsCsv> {
  const data = parseActionInput(exportSchema, input);
  return getSearchInsightsQueryCsv(data.projectId, data.period);
}

export type ExportSearchInsightsCsvAction = typeof exportSearchInsightsCsv;
export type LoadSearchInsightsPropertiesAction = typeof loadSearchInsightsProperties;
export type LoadSearchInsightsImportFactsAction = typeof loadSearchInsightsImportFacts;
export type SelectSearchInsightsPropertyAction = typeof selectSearchInsightsProperty;
export type SyncSearchInsightsNowAction = typeof syncSearchInsightsNow;

export type SearchInsightsImportAction = typeof pauseSearchInsightsImport;
