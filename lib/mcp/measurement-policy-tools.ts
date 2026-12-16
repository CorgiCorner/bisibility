import { z } from "zod";
import { operationPath } from "./operation-path";
import { mcpPublicIdSchema } from "./public-id-schema";
import type { RestCall } from "./rest-call";
import type { JsonObject, McpToolDefinition } from "./types";

const projectIdSchema = z
  .string()
  .regex(new RegExp(mcpPublicIdSchema("prj").pattern))
  .describe("Project public identifier (prj_...).");
const epochSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d*)$/u)
  .describe("Optimistic CAS policy epoch string read from get_measurement_policy.");
const manualTtlSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER)
  .nullable()
  .describe("Freshness window for manual checks in milliseconds, or null for unset.");
const cadenceGraceSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER)
  .nullable()
  .describe("Grace window beyond scheduled cadence in milliseconds, or null for unset.");
const confirmedSchema = z
  .literal(true)
  .describe("Explicit confirmation that the project's measurement policy should be saved.");

const schemas = {
  getMeasurementPolicy: z
    .object({
      project_id: projectIdSchema,
    })
    .strict(),
  configureMeasurementPolicy: z
    .object({
      project_id: projectIdSchema,
      expected_policy_epoch: epochSchema,
      manual_ttl_ms: manualTtlSchema,
      cadence_grace_ms: cadenceGraceSchema,
      confirmed: confirmedSchema,
    })
    .strict(),
};

export const measurementPolicyToolDefinitions: McpToolDefinition[] = [
  {
    name: "get_measurement_policy",
    title: "Read project measurement policy",
    description:
      "Read the project's current measurement policy state, CAS policy_epoch, manual TTL, and cadence grace settings. Call before configure_measurement_policy to obtain expected_policy_epoch.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
    execution: { taskSupport: "forbidden" },
    inputSchema: z.toJSONSchema(schemas.getMeasurementPolicy) as JsonObject,
  },
  {
    name: "configure_measurement_policy",
    title: "Configure project measurement policy",
    description:
      "Configure or update the project's measurement policy over REST using optimistic CAS on expected_policy_epoch. Required before launching rank checks when a project is unconfigured or unsupported.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    },
    execution: { taskSupport: "forbidden" },
    inputSchema: z.toJSONSchema(schemas.configureMeasurementPolicy) as JsonObject,
  },
];

export function dispatchMeasurementPolicy(name: string, input: JsonObject): RestCall | null {
  if (name !== "getMeasurementPolicy" && name !== "configureMeasurementPolicy") return null;
  if (name === "getMeasurementPolicy") {
    const parsed = schemas.getMeasurementPolicy.parse(input);
    return {
      method: "GET",
      path: operationPath("getMeasurementPolicy", parsed),
      projectId: parsed.project_id,
    };
  }
  const parsed = schemas.configureMeasurementPolicy.parse(input);
  return {
    method: "PUT",
    path: operationPath("configureMeasurementPolicy", parsed),
    projectId: parsed.project_id,
    body: {
      expected_policy_epoch: parsed.expected_policy_epoch,
      manual_ttl_ms: parsed.manual_ttl_ms,
      cadence_grace_ms: parsed.cadence_grace_ms,
      confirmed: parsed.confirmed,
    },
  };
}
