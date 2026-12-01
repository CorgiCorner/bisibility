import { paymentFailure } from "@/lib/action-payment/session";
import { isOperationAccessDeniedError } from "@/lib/operations/access-error";
import { paymentResource } from "./action-payment";
import "server-only";
import { collectTrackingDownload } from "@/lib/ai-tracking/exports/download";
import { trackingSampleProjection } from "@/lib/ai-tracking/projections/evidence";
import { trackingPageSchema } from "@/lib/ai-tracking/projections/forms";
import {
  publicTrackingPrompt,
  publicTrackingRevision,
  publicTrackingRun,
  publicTrackingSchedule,
  publicTrackingTopic,
} from "@/lib/ai-tracking/projections/public";
import { listPrompts } from "@/lib/ai-tracking/stores/prompts";
import { listTopics } from "@/lib/ai-tracking/stores/topics";
import { projectContextSuggestions } from "@/lib/ai-tracking/suggestions/project";
import type {
  AiPrompt,
  AiPromptRevision,
  AiTopic,
  AiTrackingSchedule,
} from "@/lib/generated/prisma/client";
import { ScheduleMutationError, ScheduleReviewRequiredError } from "@/lib/schedules/errors";
import { mutateAiSchedule } from "@/lib/schedules/mutations";
import { splitScheduleReview } from "@/lib/schemas/schedule-review";
import { z } from "zod";
import { trackingAcceptedDrafts } from "./ai-tracking-acceptance";
import {
  auditTrackingAcceptance,
  auditTrackingCatalog,
  auditTrackingRun,
} from "./ai-tracking-audit";
import {
  trackingCamelizeKeys as camelizeKeys,
  trackingSnakeizeKeys as snakeizeKeys,
} from "./ai-tracking-keys";
import { promptTrackerOperationPolicy } from "./ai-tracking-policy";
import { trackingQueryInput, trackingTrendsQuerySchema } from "./ai-tracking-query";
import {
  mutateTrackingCatalog,
  trackingCatalog,
  trackingLaunch,
  trackingRevisions,
  trackingRun,
  trackingRunOperation,
  trackingRuns,
  trackingSamples,
  trackingScope,
} from "./ai-tracking-service";
import { handlePromptTrackerSuggestionGeneration } from "./ai-tracking-suggestions";
import { trackingTrends } from "./ai-tracking-trends";
import { apiAiScheduleInput } from "./api-ai-schedule-input";
import type { ApiContext } from "./context";
import { projectScopes, requireApiActor } from "./context";
import { errorFromUnknown } from "./error-mapper";
import { paginateItems } from "./pagination";
import { providerOrigin } from "./request-origin";
import { dataResponse, errorResponse, listResponse } from "./responses";
import { apiScheduleReviewer, withApiScheduleAudit } from "./schedule-reviewer";
import { domainError, readJsonBody, scopedProject } from "./surface";

export async function promptTrackerRoute(ctx: ApiContext): Promise<Response | null> {
  const policy = promptTrackerOperationPolicy(ctx.method, ctx.path);
  if (!policy) return null;
  const projectPublicId = ctx.path[1];
  const scoped = scopedProject(ctx, projectPublicId);
  if (scoped) return scoped;
  try {
    return await (async () => {
      const actor = requireApiActor(ctx);
      const project = await trackingScope(actor, projectPublicId, policy.scope === "write");
      if (!projectScopes(ctx.auth).includes(policy.scope))
        return errorResponse("forbidden", `The ${policy.scope} scope is required.`, 403, {
          headers: ctx.headers,
        });
      const resource = ctx.path[3];
      const member = ctx.path[4];
      const action = ctx.path[5];
      const page = Object.fromEntries(ctx.url.searchParams);
      const raw = ctx.method === "GET" || ctx.method === "DELETE" ? {} : await readJsonBody(ctx);
      const body = camelizeKeys(raw);
      const response = (data: unknown, status = 200) =>
        dataResponse(snakeizeKeys(data), { headers: ctx.headers, status });
      const publicCatalog = async (row: unknown) =>
        resource === "topics"
          ? publicTrackingTopic(row as AiTopic)
          : resource === "prompts"
            ? publicTrackingPrompt(
                row as AiPrompt & { revisions: AiPromptRevision[] },
                await listTopics(project.id),
              )
            : publicTrackingSchedule(row as AiTrackingSchedule, await listPrompts(project.id));
      if (["topics", "prompts", "schedules"].includes(resource)) {
        if (ctx.method === "GET") {
          const items = await trackingCatalog(project.id, resource);
          const query = trackingPageSchema.parse(trackingQueryInput(ctx.url.searchParams));
          const { page, nextCursor } = paginateItems(items, query);
          return listResponse(
            (await Promise.all(page.map(publicCatalog))).map(snakeizeKeys),
            nextCursor,
            { headers: ctx.headers },
          );
        }
        const result =
          resource === "schedules"
            ? await writeLegacySchedule(ctx, project.id, actor, raw, member)
            : await mutateTrackingCatalog(project.id, resource, ctx.method, body, member);
        await auditTrackingCatalog(
          actor,
          project,
          resource as "topics" | "prompts" | "schedules",
          ctx.method,
          body,
          result,
        );
        return response(await publicCatalog(result), ctx.method === "POST" ? 201 : 200);
      }
      if (resource === "runs" || resource === "history") {
        if (ctx.method === "POST" && member === "preview") {
          const preview = await trackingLaunch(
            project.id,
            { ...(body as object), actorId: actor.id, entrySource: ctx.origin.source },
            true,
          );
          return response({ ...preview, ...paymentResource(preview) });
        }
        if (ctx.method === "POST" && !member) {
          const key = ctx.req.headers.get("Idempotency-Key");
          if (!key)
            return errorResponse("bad_request", "Idempotency-Key is required.", 400, {
              headers: ctx.headers,
            });
          const result = await trackingLaunch(
            project.id,
            {
              ...(body as object),
              idempotencyKey: key,
              entrySource: ctx.origin.source,
              origin: "manual",
              actorId: actor.id,
              actorCredential: providerOrigin(ctx.origin).credential,
            },
            false,
          );
          await auditTrackingRun(actor, project, "launch", result);
          return response(publicTrackingRun(result), 201);
        }
        if (ctx.method === "POST" && action) {
          const result = await trackingRunOperation(project.id, member, action, {
            ...(body as object),
            idempotencyKey: ctx.req.headers.get("Idempotency-Key"),
            entrySource: ctx.origin.source,
            origin: "manual",
            actorId: actor.id,
            actorCredential: providerOrigin(ctx.origin).credential,
          });
          await auditTrackingRun(actor, project, action as "cancel" | "retry", result);
          return response(publicTrackingRun(result));
        }
        if (ctx.method === "GET" && action === "samples") {
          const result = await trackingSamples(project.id, member, page);
          return listResponse(
            result.items.map(trackingSampleProjection).map(snakeizeKeys),
            result.nextCursor,
            { headers: ctx.headers },
          );
        }
        if (member) return response(publicTrackingRun(await trackingRun(project.id, member)));
        const result = await trackingRuns(project.id, page);
        return listResponse(
          result.items.map(publicTrackingRun).map(snakeizeKeys),
          result.nextCursor,
          { headers: ctx.headers },
        );
      }
      if (resource === "export" || resource === "trends") {
        if (resource === "trends") {
          const query = trackingTrendsQuerySchema.parse(trackingQueryInput(ctx.url.searchParams));
          return response(await trackingTrends(project.id, query.run_id, query.previous_run_id));
        }
        const runId = z.string().min(1).parse(page.run_id);
        const limit = z.coerce.number().int().min(1).max(100).default(50).parse(page.limit);
        const format = z.enum(["csv", "json"]).default("json").parse(page.format);
        const download = await collectTrackingDownload(
          runId,
          format,
          async (cursor) => {
            const result = await trackingSamples(project.id, runId, { limit, cursor });
            return {
              items: result.items.map(trackingSampleProjection),
              nextCursor: result.nextCursor,
            };
          },
          page.cursor,
          Math.floor(1000 / limit),
        );
        if (format === "json") return response(JSON.parse(download.content));
        const csv = download.content;
        const headers = new Headers(ctx.headers);
        headers.set("Content-Type", "text/csv; charset=utf-8");
        headers.set("Content-Disposition", 'attachment; filename="prompt-tracker-evidence.csv"');
        if (download.nextCursor) headers.set("X-Next-Cursor", download.nextCursor);
        headers.set("X-Export-Complete", String(download.complete));
        return new Response(csv, { headers });
      }
      if (resource === "suggestions") {
        if (member === "preview" || member === "generate")
          return handlePromptTrackerSuggestionGeneration(ctx, actor, project, member, body);
        if (!member) return response(await projectContextSuggestions(actor, project));
        const drafts = trackingAcceptedDrafts(body);
        const prompts = [];
        for (const draft of drafts)
          prompts.push(
            await mutateTrackingCatalog(project.id, "prompts", "POST", {
              text: draft.text,
              label: draft.category,
              category: draft.category,
              generationReference: draft.generationReference,
              providerDatasetReference: draft.providerDatasetReference,
            }),
          );
        await auditTrackingAcceptance(actor, project, prompts.length);
        const topics = await listTopics(project.id);
        return response(
          {
            prompts: prompts.map((prompt) =>
              publicTrackingPrompt(prompt as AiPrompt & { revisions: AiPromptRevision[] }, topics),
            ),
          },
          201,
        );
      }
      if (resource === "revisions")
        return response((await trackingRevisions(project.id, member)).map(publicTrackingRevision));
      return null;
    })();
  } catch (error) {
    if (isOperationAccessDeniedError(error) && error.reason === "activation_required")
      return errorFromUnknown(error, ctx.headers, ctx.url);
    if (error instanceof ScheduleReviewRequiredError || error instanceof ScheduleMutationError)
      throw error;
    const payment = paymentFailure(error);
    if (payment)
      return errorResponse("conflict", "Review the current payment quote before starting.", 409, {
        headers: ctx.headers,
        details: { reason: payment.reason },
      });
    if (error instanceof z.ZodError)
      return errorResponse("validation_failed", "Tracking input failed validation.", 422, {
        headers: ctx.headers,
        details: z.flattenError(error),
      });
    const message = error instanceof Error ? error.message : "Tracking request failed.";
    if (
      /bound to a different|preview changed|unresolved samples|reconciled terminal|known cost receipts/i.test(
        message,
      )
    )
      return errorResponse("conflict", message, 409, { headers: ctx.headers });
    if (
      /unsupported|requires|exceeds|unavailable|stale|consent|model|parameter|capability/i.test(
        message,
      )
    )
      return errorResponse("validation_failed", message, 422, { headers: ctx.headers });
    domainError(error);
  }
}

async function writeLegacySchedule(
  ctx: ApiContext,
  projectId: string,
  actor: ReturnType<typeof requireApiActor>,
  raw: unknown,
  id?: string,
) {
  const { body, review } = splitScheduleReview(raw);
  const method = ctx.method as "POST" | "PATCH" | "DELETE";
  const input = method === "DELETE" ? {} : apiAiScheduleInput(ctx, body, method === "PATCH");
  const result = await withApiScheduleAudit(ctx, () =>
    mutateAiSchedule(projectId, actor, method, input, id, {
      atomic: true,
      gate: true,
      review,
      reviewPrincipal: apiScheduleReviewer(ctx),
    }),
  );
  if ("unchanged" in result) {
    const row = ((await trackingCatalog(projectId, "schedules")) as AiTrackingSchedule[]).find(
      (schedule) => schedule.publicId === id,
    );
    if (row) return row;
  }
  return result;
}
