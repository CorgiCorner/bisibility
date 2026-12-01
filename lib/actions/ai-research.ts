"use server";
import { recordQualifiedUse } from "@/lib/achievements/record-use";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { listAgentReports } from "@/lib/agent-reports/service";
import { getAiResearchCatalog, getPromptEngineOptions } from "@/lib/ai-research/catalog-service";
import { aiHistoryPayments } from "@/lib/ai-research/history-payment";
import type { AiResearchOutcome } from "@/lib/ai-research/outcome-types";
import { promptSchema, visibilitySchema } from "@/lib/ai-research/schema";
import { analyzeAiVisibility, compareAiPrompts } from "@/lib/ai-research/service";
import { ACTIVATION_REQUIRED_DETAIL } from "@/lib/api/responses";
import { AuthorizationError, getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { captureProjectWork } from "@/lib/challenge-report/capture-project-work";
import { isProjectReadOnly } from "@/lib/deployment/project-write-mode";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { moduleSupport } from "@/lib/providers/module-support";
import { budgetFailureResult } from "@/lib/rank-check/budget-failure";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { notFound } from "next/navigation";
import { getActionActor, ProjectNotFoundError, requireProjectScope } from "./_shared";

function activationFailure(error: unknown) {
  if (!isActivationRequiredError(error)) return null;
  return { ok: false as const, reason: error.reason, message: ACTIVATION_REQUIRED_DETAIL };
}

async function catalogForApp(projectId: string) {
  try {
    return await getAiResearchCatalog(projectId);
  } catch (error) {
    const failure = activationFailure(error);
    if (failure) return failure;
    throw error;
  }
}

export async function analyzeAiResearchAction(
  projectId: string,
  mode: "visibility" | "prompt",
  input: unknown,
): Promise<AiResearchOutcome> {
  const data = (mode === "visibility" ? visibilitySchema : promptSchema).parse(input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", projectId, { type: "project" });
  try {
    const result = await (mode === "visibility" ? analyzeAiVisibility : compareAiPrompts)(
      { projectId: project.id, actorId: actor.id, origin: APP_REQUEST_ORIGIN },
      { ...data, require_payment: !data.estimate_only },
    );
    if (result?.ok && !result.estimate && !result.cached && !data.estimate_only) {
      recordAppAction(actor);
      captureProjectWork(actor.id, project.id);
    }
    recordQualifiedUse({
      actorId: actor.id,
      operation: "runAiResearch",
      estimate: data.estimate_only,
      success: result != null && result.ok !== false,
    });

    return result;
  } catch (error) {
    const activation = activationFailure(error);
    if (activation) return activation;
    const budget = budgetFailureResult(error);
    if (budget) return { ok: false as const, reason: budget.code, message: budget.message };
    throw error;
  }
}
export async function getAiResearchPage(projectId: string, mode: "visibility" | "prompt") {
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" }).catch(
    (error: unknown) => {
      if (
        error instanceof ProjectNotFoundError ||
        (error instanceof AuthorizationError && error.code === "forbidden")
      ) {
        notFound();
      }
      throw error;
    },
  );
  const history = await listAgentReports({
    projectId: project.id,
    kind: mode === "visibility" ? "ai_visibility" : "prompt_explorer",
    limit: 10,
  });
  const payments = await aiHistoryPayments(
    project.id,
    history.map((row) => row.id),
  );
  const catalogOutcome = await catalogForApp(project.id);
  const engineOptions = mode === "prompt" ? await getPromptEngineOptions(project.id) : [];
  return {
    engineOptions,
    ...moduleSupport("aiResearch"),
    catalog: catalogOutcome.ok ? catalogOutcome.catalog : undefined,
    catalogError: catalogOutcome.ok ? undefined : catalogOutcome.message,
    catalogFailure: catalogOutcome.ok ? undefined : catalogOutcome.reason,
    domain: trackedProjectDomain(project.domain) ?? "",
    history: history.map((row) => ({
      ...row,
      ...(payments.has(row.id) ? { originalPayment: payments.get(row.id) } : {}),
    })),
    canRun:
      canProjectAction(getProjectRole(actor, project.id), "create", "project") &&
      !isProjectReadOnly(project.writeMode),
  };
}

export async function getAiResearchCatalogAction(projectId: string) {
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "read", projectId, { type: "project" });
  return catalogForApp(project.id);
}
