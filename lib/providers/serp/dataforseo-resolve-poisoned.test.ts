import { describe, expect, it } from "vitest";
import type { SerpRankInput } from "../types";
import type { DataForSeoQueuedTaskInput } from "./dataforseo-queued";
import { queuedRankTaskPayload } from "./dataforseo-queued-payload";
import { dataForSeoRankTask } from "./dataforseo-rank-request";

const location = {
  gl: "us",
  hl: "en",
  primaryGeoCode: 2840,
  primaryGeoName: "United States",
  secondaryGeoName: "United States",
} as SerpRankInput["location"];

function live(restoreAlteredSerpResults?: boolean) {
  return dataForSeoRankTask({
    depth: 10,
    device: "desktop",
    domain: "example.com",
    keyword: "rank tracker",
    location,
    restoreAlteredSerpResults,
    stopOnMatch: false,
  });
}

function queued(restoreAlteredSerpResults?: boolean) {
  return queuedRankTaskPayload(
    {
      attribution: { tag: "app=bisibility" },
      depth: 10,
      device: "desktop",
      domain: "example.com",
      keyword: "rank tracker",
      location,
      restoreAlteredSerpResults,
      stopOnMatch: false,
    } as DataForSeoQueuedTaskInput,
    "normal",
  );
}

describe("altered Google results on a rank task", () => {
  it.each([undefined, true])("asks for the unaltered page when the setting is %s", (setting) => {
    expect(live(setting)).toMatchObject({ resolve_poisoned_results: true });
    expect(queued(setting)).toMatchObject({ resolve_poisoned_results: true });
  });

  it("omits the field when the project has turned restoration off", () => {
    expect(live(false)).not.toHaveProperty("resolve_poisoned_results");
    expect(queued(false)).not.toHaveProperty("resolve_poisoned_results");
  });
});
