import { DefinitionConflictError } from "@/lib/measurement-definitions/errors";
import { LaunchRankCheckRunError } from "@/lib/rank-check/runs/launch-types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  configure: vi.fn(),
  read: vi.fn(),
}));

vi.mock("@/lib/measurement-definitions/host-policy-snapshot", () => ({
  readHostDefinitionPolicy: mocks.read,
}));
vi.mock("@/lib/measurement-definitions/host-policy-configuration", () => ({
  configureHostDefinitionPolicy: mocks.configure,
}));

import type { ApiContext } from "./context";
import { errorFromUnknown } from "./error-mapper";
import {
  configureProjectMeasurementPolicy,
  getProjectMeasurementPolicy,
} from "./measurement-policy";

const projectPublicId = "prj_a00000000000000000000000";

function makeCtx(overrides: Partial<ApiContext> & { body?: unknown } = {}) {
  const { body, ...rest } = overrides;
  return {
    auth: {
      project: { id: "project_1", publicId: projectPublicId, isSample: false },
      apiKey: { id: "key_1" },
    },
    actor: { id: "user_1", memberships: [{ projectId: "project_1", role: "owner" as const }] },
    actorId: "user_1",
    headers: new Headers(),
    instance: "urn:bisibility:api:v1:/projects/test/measurement-policy",
    origin: {
      surface: "api" as const,
      credentialKind: "personal_token" as const,
      credentialId: "pat_1",
    },
    path: ["projects", projectPublicId, "measurement-policy"],
    req: new Request(
      `https://bisibility.test/api/v1/projects/${projectPublicId}/measurement-policy`,
      {
        method: "PUT",
        ...(body !== undefined
          ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } }
          : {}),
      },
    ),
    url: new URL(`https://bisibility.test/api/v1/projects/${projectPublicId}/measurement-policy`),
    ...rest,
  } as unknown as ApiContext;
}

describe("measurement policy REST handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads project measurement policy state and epoch", async () => {
    mocks.read.mockResolvedValue({
      state: "unconfigured",
      policyEpoch: "0",
      config: null,
      projectWritable: true,
    });
    const res = await getProjectMeasurementPolicy(makeCtx(), projectPublicId);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      project_id: projectPublicId,
      state: "unconfigured",
      policy_epoch: "0",
      manual_ttl_ms: null,
      cadence_grace_ms: null,
      project_writable: true,
    });
  });

  it("supports project_key credentials without a user actor", async () => {
    mocks.configure.mockResolvedValue({ policyEpoch: "1", changed: true });
    const ctx = makeCtx({
      actor: undefined,
      actorId: undefined,
      origin: {
        surface: "programmatic",
        credentialKind: "project_key",
        credentialId: "key_1",
        source: "api",
      },
      body: {
        expected_policy_epoch: "0",
        manual_ttl_ms: null,
        cadence_grace_ms: null,
        confirmed: true,
      },
    });
    const res = await configureProjectMeasurementPolicy(ctx, projectPublicId);
    expect(res.status).toBe(200);
    expect(mocks.configure).toHaveBeenCalledWith(
      expect.anything(),
      {
        actor: null,
        auditActorId: null,
        credential: { kind: "project_key", id: "key_1", projectId: "project_1" },
      },
      expect.objectContaining({ expectedPolicyEpoch: "0", confirmed: true }),
    );
    expect(await res.json()).toEqual({
      project_id: projectPublicId,
      state: "ready",
      policy_epoch: "1",
      changed: true,
      repreview_required: true,
    });
  });

  it("returns 403 sample_project when configuring a sample project", async () => {
    const ctx = makeCtx({
      auth: {
        project: { id: "project_1", publicId: projectPublicId, isSample: true },
      } as unknown as ApiContext["auth"],
      body: {
        expected_policy_epoch: "0",
        manual_ttl_ms: null,
        cadence_grace_ms: null,
        confirmed: true,
      },
    });
    let thrown: unknown;
    try {
      await configureProjectMeasurementPolicy(ctx, projectPublicId);
    } catch (error) {
      thrown = error;
    }
    const res = errorFromUnknown(thrown, new Headers(), ctx.url);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ title: "Sample project" });
  });

  it("maps DefinitionConflictError to 409 with current_policy_epoch", async () => {
    const res = errorFromUnknown(
      new DefinitionConflictError("7"),
      new Headers(),
      new URL(`https://bisibility.test/api/v1/projects/${projectPublicId}/measurement-policy`),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      details: {
        code: "measurement_definition_conflict",
        current_policy_epoch: "7",
      },
    });
  });

  it("maps unconfigured and capability_unsupported launch errors with distinct actionable guidance", async () => {
    const unconfigured = errorFromUnknown(
      new LaunchRankCheckRunError(
        "measurement_policy_unconfigured",
        undefined,
        undefined,
        projectPublicId,
      ),
      new Headers(),
      new URL("https://bisibility.test/api/v1/keywords/kw_1/checks"),
    );
    expect(unconfigured.status).toBe(409);
    expect(await unconfigured.json()).toMatchObject({
      details: {
        code: "measurement_policy_unconfigured",
        resolve: {
          rest: {
            method: "PUT",
            path: `/api/v1/projects/${projectPublicId}/measurement-policy`,
          },
          mcp_tool: "configure_measurement_policy",
          docs_url: "https://bisibility.com/docs/api",
        },
      },
    });

    const capability = errorFromUnknown(
      new LaunchRankCheckRunError("measurement_policy_capability_unsupported"),
      new Headers(),
      new URL("https://bisibility.test/api/v1/keywords/kw_1/checks"),
    );
    expect(capability.status).toBe(422);
    const capabilityBody = await capability.json();
    expect(capabilityBody.details).toEqual({
      code: "measurement_policy_capability_unsupported",
    });
  });
});
