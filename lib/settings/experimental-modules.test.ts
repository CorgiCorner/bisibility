import {
  experimentalModuleKeys,
  experimentalModulesSchema,
  hasExperimentalModule,
  normalizeExperimentalModules,
} from "@/lib/settings/experimental-modules";
import { describe, expect, it } from "vitest";

describe("experimental modules", () => {
  it("retires competitors cleanly while still dropping retired stored keys", () => {
    expect(experimentalModuleKeys).toEqual([]);
    expect(
      experimentalModulesSchema.safeParse({
        enabledExperimentalModules: ["timeline", "not-a-module"],
        projectId: "prj_abcdefghijklmnopqrstuvwx",
      }).success,
    ).toBe(false);
    expect(
      experimentalModulesSchema.parse({
        enabledExperimentalModules: ["timeline", "promptPlayground", "competitors"],
        projectId: "prj_abcdefghijklmnopqrstuvwx",
      }).enabledExperimentalModules,
    ).toEqual([]);
    expect(
      experimentalModulesSchema.parse({
        enabledExperimentalModules: ["timeline"],
        projectId: "prj_abcdefghijklmnopqrstuvwx",
      }).enabledExperimentalModules,
    ).toEqual([]);
  });

  it("resolves missing defaults to no enabled modules", () => {
    expect(normalizeExperimentalModules(undefined)).toEqual([]);
    expect(normalizeExperimentalModules(null)).toEqual([]);
  });

  it("drops unknown and retired stored values when normalizing", () => {
    const enabled = normalizeExperimentalModules([
      "unknown",
      "competitors",
      "timeline",
      "promptPlayground",
    ]);

    expect(enabled).toEqual([]);
    expect(hasExperimentalModule(enabled, "competitors" as never)).toBe(false);
  });
});
