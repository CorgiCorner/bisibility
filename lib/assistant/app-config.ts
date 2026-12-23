import "server-only";
import { type AppTokenPrincipal, principalScopes } from "@/lib/api/app-principal";
import { hasApiScope } from "@/lib/api/scope-policy";
import { prisma } from "@/lib/db/prisma";
import { AssistantRequestError, assistantEnabled, assistantProject } from "./access";
import { appAssistantAvailable, readAiConsent, readFreeQuestions } from "./app-extension";
import type { FreeQuestionPlan, FreeQuestionView } from "./app-types";
import { assistantConfig, readOnlyStarters } from "./config";
import { killSwitchRefusal, readAssistantKillSwitch } from "./kill-switch";

/** The instance runs the assistant and this person may use it from the app. */
export async function appAssistantEnabled(userId: string) {
  return assistantEnabled() && (await appAssistantAvailable(userId));
}

export async function requireAppAssistant(userId: string) {
  if (!(await appAssistantEnabled(userId))) throw new AssistantRequestError("not_configured", 503);
}

function freeFunding(view: FreeQuestionView, plan: FreeQuestionPlan) {
  return {
    available: view.reason === null,
    credential: null,
    mode: "free" as const,
    provider: plan.model.provider,
    reason: view.reason,
    usage: null,
  };
}

/** Everything the app needs to show the assistant and to explain why it cannot answer. */
export async function appAssistantConfig(principal: AppTokenPrincipal, projectPublicId: string) {
  const { userId } = principal;
  const [project, base, consent, killSwitch] = await Promise.all([
    assistantProject(projectPublicId, userId),
    assistantConfig(projectPublicId, userId),
    readAiConsent(userId),
    readAssistantKillSwitch(),
  ]);
  const scopes = await principalScopes(principal, project.role);
  if (!scopes) throw new AssistantRequestError("permission_denied", 401);
  const stored = await prisma.$transaction((tx) =>
    readFreeQuestions(tx, { projectOwnerId: project.ownerId, userId }),
  );
  const paused = killSwitchRefusal(killSwitch, "free");
  const free = stored && paused ? { ...stored, reason: paused } : stored;
  const available = base.enabled && (await appAssistantAvailable(userId));
  const plan = free?.plan ?? null;
  const reads = Boolean(free) || project.readOnly || !hasApiScope(scopes, "write");
  const granted = consent.granted || !consent.required;
  return {
    ...base,
    consent: { granted, required: consent.required },
    defaults: free
      ? {
          funding: plan ? { mode: "free" as const, provider: plan.model.provider } : null,
          modelId: plan?.model.id ?? null,
        }
      : base.defaults,
    enabled: available,
    free: free && {
      remaining: free.remaining,
      resetsAt: free.resetsAt?.toISOString() ?? null,
      total: free.total,
      used: free.used,
    },
    funding: free ? (plan ? [freeFunding(free, plan)] : []) : base.funding,
    limits: { ...base.limits, maxSteps: free && plan ? plan.maxSteps : base.limits.maxSteps },
    models: free ? base.models.filter((model) => model.id === plan?.model.id) : base.models,
    project: { ...base.project, readOnly: project.readOnly || !hasApiScope(scopes, "write") },
    reason: available ? (free && !plan ? free.reason : null) : ("not_configured" as const),
    starters: !available ? [] : reads ? readOnlyStarters(base.starters) : base.starters,
  };
}
