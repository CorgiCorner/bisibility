import "server-only";
import { createKeywordBatchSet } from "@/lib/actions/keyword-helpers";
import { linkCheckSchedule, resolveCheckSchedule } from "@/lib/actions/keyword-schedule-assignment";
import {
  deferredKeywordLocations,
  resolveLocationForReview,
} from "@/lib/api/deferred-keyword-location";
import { parseKeywordCreateBody } from "@/lib/api/keyword-create-input";
import {
  createMarket,
  loadCreateDefaultMarket,
  locationInput,
} from "@/lib/api/keyword-create-market";
import { requireApiPublicId } from "@/lib/api/public-id";
import { keywordInclude, keywordResources } from "@/lib/api/resources";
import { writeAudit } from "@/lib/auth/audit";
import { prisma } from "@/lib/db/prisma";
import { keywordIdsWhere } from "@/lib/keywords/ids-where";
import { lockProjectForProviderMutation } from "@/lib/provider-allocations/project-lock";
import { scheduleNotFound } from "@/lib/schedules/errors";
import { commitKeywordCreate } from "@/lib/schedules/keyword-create-write";
import type { ScheduleReviewSubmission } from "@/lib/schedules/review-commit";
import { denormalizedLocationLabel } from "@/lib/serp/location-label";
import type { ScheduleToolContext } from "./schedule-tool-auth";
import { invalidScheduleInput, membershipInput } from "./schedule-tool-input";
import { addKeywordsBody } from "./tool-arguments";
import type { JsonObject } from "./types";

export async function keywordMembership(context: ScheduleToolContext, input: unknown) {
  const parsed = membershipInput.parse(input);
  const keywordIds = [...new Set(parsed.keyword_ids)].sort();
  const where = { ...keywordIdsWhere(context.project.id, keywordIds), archivedAt: null };
  if ((await prisma.keyword.count({ where })) !== keywordIds.length) throw scheduleNotFound();
  return { keywordIds, scheduleId: parsed.schedule_id };
}

export async function prepareScheduledKeywords(context: ScheduleToolContext, input: JsonObject) {
  const scheduleId = requireApiPublicId(input.schedule_id, "sch");
  const items = parseKeywordCreateBody(addKeywordsBody({ ...input, schedule_id: undefined }));
  if (items.some((item) => item.frequency !== undefined || item.schedule !== undefined))
    throw invalidScheduleInput();
  const projectId = context.project.id;
  const defaults = await loadCreateDefaultMarket(projectId, prisma);
  const deferred = deferredKeywordLocations(prisma);
  const rows = [];
  for (const item of items) {
    const market = createMarket(item, defaults);
    const resolved = await resolveLocationForReview(locationInput(market, projectId), deferred);
    rows.push({ item, market, resolved });
  }
  const change = {
    op: "keywords-create" as const,
    scheduleId,
    cadence: null,
    keywords: rows.map(({ item, market, resolved }) => ({
      keyword: item.keyword,
      device: market.device,
      locationKey: resolved.location.canonicalKey,
    })),
  };
  return { change, deferred, rows };
}

export async function addScheduledKeywords(
  context: ScheduleToolContext,
  input: JsonObject,
  review: ScheduleReviewSubmission | undefined,
) {
  context.requirePermission("create", "keyword");
  const { change, deferred, rows } = await prepareScheduledKeywords(context, input);
  const { actor, project, reviewer } = context;
  return commitKeywordCreate(project.id, reviewer, change, review, async (tx, admission) => {
    await lockProjectForProviderMutation(tx, project.id);
    const schedule = await resolveCheckSchedule(tx, project.id, change.scheduleId);
    if (!schedule) throw scheduleNotFound();
    const locationIds = await deferred.flush(tx);
    const persisted = await createKeywordBatchSet(
      tx,
      project.id,
      rows.map(({ item, market, resolved }) => ({
        device: market.device,
        keyword: item.keyword,
        location: denormalizedLocationLabel(resolved.location),
        locationId: locationIds.get(resolved.location.id) ?? resolved.location.id,
        tags: item.tags,
        targetUrl: item.target_url,
        topic: item.topic,
        intent: item.intent,
        schedule: null,
      })),
    );
    await linkCheckSchedule(
      tx,
      project.id,
      schedule,
      [...persisted.created, ...persisted.restored],
      admission,
    );
    const hydrated = await tx.keyword.findMany({
      include: keywordInclude,
      where: {
        projectId: project.id,
        id: { in: persisted.accepted.map(({ keyword }) => keyword.id) },
      },
    });
    const resources = await keywordResources(hydrated, project.publicId);
    const byId = new Map(hydrated.map((keyword, index) => [keyword.id, resources[index]]));
    const results = persisted.accepted.map(({ created, keyword }, index) => {
      const resource = byId.get(keyword.id);
      if (!resource) throw new Error("Keyword could not be created.");
      const warning = rows[index]?.resolved.warning;
      return {
        keyword: resource,
        status: created ? "created" : "skipped",
        ...(warning ? { warning } : {}),
      };
    });
    const created = persisted.created.length;
    const skipped = results.length - created;
    await writeAudit(
      {
        action: "keyword.batch_add",
        actorId: actor.id,
        after: { created, skipped },
        projectId: project.id,
        targetId: project.publicId,
        targetType: "project",
      },
      tx,
    );
    const warnings = [...new Set(results.flatMap((result) => result.warning ?? []))];
    return { created, skipped, results, ...(warnings.length ? { warnings } : {}) };
  });
}
