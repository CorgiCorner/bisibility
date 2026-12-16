import { describe, expect, it } from "vitest";
import {
  dispatchMeasurementPolicy,
  measurementPolicyToolDefinitions,
} from "./measurement-policy-tools";

describe("measurement policy MCP tools", () => {
  const projectId = "prj_a00000000000000000000000";

  it("publishes canonical tool definitions with expected hints", () => {
    expect(measurementPolicyToolDefinitions.map((tool) => tool.name)).toEqual([
      "get_measurement_policy",
      "configure_measurement_policy",
    ]);
    expect(measurementPolicyToolDefinitions[0].annotations.readOnlyHint).toBe(true);
    expect(measurementPolicyToolDefinitions[1].annotations.readOnlyHint).toBe(false);
    expect(measurementPolicyToolDefinitions[1].annotations.destructiveHint).toBe(false);
  });

  it("dispatches get_measurement_policy and configure_measurement_policy to REST", () => {
    expect(dispatchMeasurementPolicy("getMeasurementPolicy", { project_id: projectId })).toEqual({
      method: "GET",
      path: `/projects/${projectId}/measurement-policy`,
      projectId,
    });
    expect(
      dispatchMeasurementPolicy("configureMeasurementPolicy", {
        project_id: projectId,
        expected_policy_epoch: "0",
        manual_ttl_ms: null,
        cadence_grace_ms: null,
        confirmed: true,
      }),
    ).toEqual({
      method: "PUT",
      path: `/projects/${projectId}/measurement-policy`,
      projectId,
      body: {
        expected_policy_epoch: "0",
        manual_ttl_ms: null,
        cadence_grace_ms: null,
        confirmed: true,
      },
    });
    expect(dispatchMeasurementPolicy("otherTool", { project_id: projectId })).toBeNull();
  });
});
