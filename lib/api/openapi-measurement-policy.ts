import { publicIdSchema } from "./openapi-public-id";
import { openEnum } from "./openapi-sdk-schema";

type Bearer = (
  summary: string,
  operationId: string,
  schema: object,
  requestSchema?: object,
  parameters?: object[],
  options?: { requestRequired?: boolean },
) => object;

const nullableNonNegativeInt = { type: ["integer", "null"], minimum: 0 } as const;

export const measurementPolicySchemas = {
  MeasurementPolicy: {
    type: "object",
    additionalProperties: false,
    required: [
      "project_id",
      "state",
      "policy_epoch",
      "manual_ttl_ms",
      "cadence_grace_ms",
      "project_writable",
    ],
    properties: {
      project_id: publicIdSchema("prj"),
      state: {
        type: "string",
        enum: ["ready", "unconfigured", "unsupported", "authority_unavailable"],
        ...openEnum("MeasurementPolicyState"),
      },
      policy_epoch: {
        type: ["string", "null"],
        pattern: "^(?:0|[1-9]\\d*)$",
      },
      manual_ttl_ms: nullableNonNegativeInt,
      cadence_grace_ms: nullableNonNegativeInt,
      project_writable: { type: "boolean" },
    },
  },
  MeasurementPolicyConfigureInput: {
    type: "object",
    additionalProperties: false,
    required: ["expected_policy_epoch", "manual_ttl_ms", "cadence_grace_ms", "confirmed"],
    properties: {
      expected_policy_epoch: {
        type: "string",
        pattern: "^(?:0|[1-9]\\d*)$",
      },
      manual_ttl_ms: nullableNonNegativeInt,
      cadence_grace_ms: nullableNonNegativeInt,
      confirmed: { type: "boolean", const: true },
    },
  },
  MeasurementPolicyConfigureResult: {
    type: "object",
    additionalProperties: false,
    required: ["project_id", "state", "policy_epoch", "changed", "repreview_required"],
    properties: {
      project_id: publicIdSchema("prj"),
      state: { type: "string", const: "ready" },
      policy_epoch: {
        type: "string",
        pattern: "^(?:0|[1-9]\\d*)$",
      },
      changed: { type: "boolean" },
      repreview_required: { type: "boolean", const: true },
    },
  },
};

export function measurementPolicyPaths(bearer: Bearer) {
  return {
    "/projects/{project_id}/measurement-policy": {
      get: bearer("Read project measurement policy", "getMeasurementPolicy", {
        $ref: "#/components/schemas/MeasurementPolicy",
      }),
      put: bearer(
        "Configure project measurement policy",
        "configureMeasurementPolicy",
        { $ref: "#/components/schemas/MeasurementPolicyConfigureResult" },
        { $ref: "#/components/schemas/MeasurementPolicyConfigureInput" },
        undefined,
        { requestRequired: true },
      ),
    },
  };
}
