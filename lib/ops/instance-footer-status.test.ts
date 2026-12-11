import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/redis/redis", () => ({ redisConfigured: () => true }));

import { instanceFooterStatus } from "./instance-footer-status";
import type { WorkerLiveness } from "./liveness";

function liveness(overrides: Partial<WorkerLiveness>): WorkerLiveness {
  return {
    alertDeliveryTaskQueue: null,
    appliedMigration: null,
    bundledMigration: null,
    environment: "unknown",
    heartbeatAgeMs: null,
    heartbeatState: "unreadable",
    lastSeenAt: null,
    namespace: null,
    release: "unknown",
    revision: "unknown",
    schedulerDriver: "unknown",
    schedulerMode: "unknown",
    schemaComparison: "unknown",
    status: "unknown",
    taskQueue: null,
    ...overrides,
  };
}

describe("instance footer status", () => {
  it("does not present a heartbeat this request could not read as manual mode", () => {
    expect(instanceFooterStatus(liveness({ heartbeatState: "unreadable" }), true)).toEqual({
      schemaStatus: "unknown",
      workerStatus: "unreadable",
    });
    expect(instanceFooterStatus(liveness({ heartbeatState: "invalid" }), true).workerStatus).toBe(
      "unreadable",
    );
  });

  it("keeps manual mode for instances without Redis or without any worker heartbeat", () => {
    expect(
      instanceFooterStatus(liveness({ heartbeatState: "unreadable" }), false).workerStatus,
    ).toBe("unknown");
    expect(instanceFooterStatus(liveness({ heartbeatState: "absent" }), true).workerStatus).toBe(
      "unknown",
    );
  });

  it("passes observed worker and schema states through", () => {
    expect(
      instanceFooterStatus(
        liveness({ heartbeatState: "stale", schemaComparison: "worker-behind", status: "stale" }),
      ),
    ).toEqual({ schemaStatus: "drift", workerStatus: "stale" });
    expect(
      instanceFooterStatus(
        liveness({ heartbeatState: "fresh", schemaComparison: "ok", status: "ok" }),
      ),
    ).toEqual({ schemaStatus: "ok", workerStatus: "ok" });
  });
});
