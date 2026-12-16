import "server-only";

import { AuthorizationError } from "@/lib/auth/authorize";
import { prisma } from "@/lib/db/prisma";
import { configureHostDefinitionPolicy } from "@/lib/measurement-definitions/host-policy-configuration";
import { readHostDefinitionPolicy } from "@/lib/measurement-definitions/host-policy-snapshot";
import type { DefinitionActorContext } from "@/lib/measurement-definitions/model";
import { SampleProjectError } from "@/lib/rank-check/runs/launch-types";
import { type ApiContext, forbidden, projectMatches, requireApiActor } from "./context";
import { configureMeasurementPolicyWireSchema } from "./measurement-policy-schema";
import { resourceResponse } from "./responses";
import { parseApiInput, readJsonBody } from "./surface";

function measurementPolicyContext(ctx: ApiContext): DefinitionActorContext {
  if (ctx.origin.surface === "app") {
    return { actor: requireApiActor(ctx) };
  }
  const kind = ctx.origin.credentialKind;
  if (kind !== "project_key" && kind !== "personal_token" && kind !== "oauth_client") {
    throw new AuthorizationError("forbidden");
  }
  if (kind === "project_key") {
    if (!("apiKey" in ctx.auth) || ctx.origin.credentialId !== ctx.auth.apiKey.id) {
      throw new AuthorizationError("forbidden");
    }
    return {
      actor: null,
      auditActorId: null,
      credential: {
        kind: "project_key",
        id: ctx.origin.credentialId,
        projectId: ctx.auth.project.id,
      },
    };
  }
  const actor = requireApiActor(ctx);
  return {
    actor,
    auditActorId: actor.id,
    credential: { kind, id: ctx.origin.credentialId },
  };
}

export async function getProjectMeasurementPolicy(ctx: ApiContext, projectId: string) {
  if (!projectMatches(ctx.auth, projectId)) {
    return forbidden(ctx, "API key is not scoped to this project.");
  }
  const snapshot = await readHostDefinitionPolicy(
    prisma,
    measurementPolicyContext(ctx),
    ctx.auth.project.publicId,
  );
  return resourceResponse(
    {
      project_id: ctx.auth.project.publicId,
      state: snapshot.state,
      policy_epoch: snapshot.policyEpoch,
      manual_ttl_ms: snapshot.config?.freshness.manualTtlMs ?? null,
      cadence_grace_ms: snapshot.config?.freshness.cadenceGraceMs ?? null,
      project_writable: snapshot.projectWritable,
    },
    { headers: ctx.headers },
  );
}

export async function configureProjectMeasurementPolicy(ctx: ApiContext, projectId: string) {
  if (!projectMatches(ctx.auth, projectId)) {
    return forbidden(ctx, "API key is not scoped to this project.");
  }
  const context = measurementPolicyContext(ctx);
  if ((ctx.auth.project as { isSample?: boolean }).isSample) throw new SampleProjectError();
  const input = parseApiInput(configureMeasurementPolicyWireSchema, await readJsonBody(ctx));
  const result = await configureHostDefinitionPolicy(prisma, context, {
    projectId: ctx.auth.project.publicId,
    expectedPolicyEpoch: input.expectedPolicyEpoch,
    manualTtlMs: input.manualTtlMs,
    cadenceGraceMs: input.cadenceGraceMs,
    confirmed: input.confirmed,
  });
  return resourceResponse(
    {
      project_id: ctx.auth.project.publicId,
      state: "ready" as const,
      policy_epoch: result.policyEpoch,
      changed: result.changed,
      repreview_required: true as const,
    },
    { headers: ctx.headers },
  );
}
