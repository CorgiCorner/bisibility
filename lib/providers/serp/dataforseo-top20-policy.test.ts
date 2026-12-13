import { frozenRequest } from "@/lib/measurement-definitions/canonical";
import { nativeBindingFixture } from "@/lib/measurement-definitions/worker-native.fixtures";
import { describe, expect, it } from "vitest";
import { dataForSeoRankTask } from "./dataforseo-rank-request";

const input = {
  keyword: "test",
  domain: "example.com",
  device: "desktop" as const,
  location: {
    gl: "us",
    hl: "en",
    primaryGeoCode: 2840,
    primaryGeoName: "United States",
    secondaryGeoName: "United States",
  },
};
describe("DataForSEO stop-on-match policy", () => {
  it.each([10, 20, 50, 100] as const)(
    "compiles compilerVersion 3 with stopOnMatch false at depth %i and omits stop_crawl_on_match",
    (depth) => {
      for (const stopOnMatch of [true, false, undefined]) {
        const source = nativeBindingFixture("dataforseo").source;
        if (!source.policy.defaults) throw new Error("Missing fixture defaults");
        source.policy.defaults.serpStopOnMatch = stopOnMatch ?? true;
        const request = frozenRequest(source, "dataforseo", depth);
        expect(request).toMatchObject({
          compilerVersion: 3,
          stopOnMatch: false,
          findTargetsIn: null,
        });
        const task = dataForSeoRankTask({ ...input, depth, stopOnMatch: request.stopOnMatch });
        expect(task.depth).toBe(depth);
        expect(task).not.toHaveProperty("stop_crawl_on_match");
        expect(task).not.toHaveProperty("find_targets_in");
      }
    },
  );
  it.each([10, 20, 50, 100] as const)(
    "never emits stop_crawl_on_match at native transport even if legacy stopOnMatch is true (depth %i)",
    (depth) => {
      const task = dataForSeoRankTask({ ...input, depth, stopOnMatch: true });
      expect(task.depth).toBe(depth);
      expect(task).not.toHaveProperty("stop_crawl_on_match");
      expect(task).not.toHaveProperty("find_targets_in");
    },
  );
});
