import { describe, expect, it } from "vitest";
import {
  detectKeywordColumnPreset,
  visibilityForKeywordColumnPreset,
} from "./keyword-column-presets";

describe("keyword-column-presets", () => {
  it("detects each column preset round-trip and returns null for custom visibility", () => {
    for (const preset of ["all", "monitoring", "research", "search_console"] as const) {
      const vis = visibilityForKeywordColumnPreset(preset);
      expect(detectKeywordColumnPreset(vis)).toBe(preset);
    }

    const monitoring = visibilityForKeywordColumnPreset("monitoring");
    expect(monitoring.clicks).toBe(false);
    expect(monitoring.sparkline).toBe(true);

    const custom = { ...monitoring, clicks: true };
    expect(detectKeywordColumnPreset(custom)).toBeNull();
  });
});
