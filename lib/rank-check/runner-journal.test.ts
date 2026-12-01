import type { ProviderRequestAttribution } from "@/lib/provider-usage/tag";
import { providerAllocationMetadata } from "@/lib/providers/runtime-allocation-metadata";
import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({
  estimate: null as { cents: string; units: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/provider-usage/request-journal", () => ({
  createProviderRequestJournal: (
    _db: unknown,
    input: { estimate: { cents: string; units: string } },
  ) => {
    captured.estimate = input.estimate;
    return input;
  },
}));

import type { RunCheckInput } from "./runner-input";
import { runnerRequestJournal } from "./runner-journal";

const usage: ProviderRequestAttribution = {
  context: {
    correlationId: "check_1",
    feature: "rank_check",
    projectId: "project_1",
    source: "app",
    trigger: "manual",
  },
  tag: "fixture-tag",
};

function check(restoreAlteredSerpResults: boolean): RunCheckInput {
  return {
    connection: {
      credentialsEncrypted: "encrypted",
      id: "connection_1",
      provider: "dataforseo",
    },
    keyword: {
      device: "desktop",
      domain: "example.com",
      id: "keyword_1",
      location: {
        gl: "us",
        hl: "en",
        primaryGeoCode: null,
        primaryGeoName: "United States",
        secondaryGeoName: "United States",
      },
      text: "rank fixture",
    },
    projectId: "project_1",
    restoreAlteredSerpResults,
    schedule: { frequency: "manual" },
  };
}

describe("own-key journal estimate", () => {
  beforeEach(() => {
    captured.estimate = null;
  });

  it("prices the surcharge page only when the project keeps restoration on", () => {
    const allocation = providerAllocationMetadata("dataforseo");
    runnerRequestJournal(check(true), "dataforseo", 10, usage, allocation, false);
    expect(captured.estimate?.cents).toBe("0.4000");
    runnerRequestJournal(check(false), "dataforseo", 10, usage, allocation, false);
    expect(captured.estimate?.cents).toBe("0.2000");
    expect(captured.estimate?.units).toBe("1");
  });
});
