import { describe, expect, it } from "vitest";
import { resolveBacklinksPageEntry } from "./recent-target-match";

const now = new Date("2026-12-14T10:00:00.000Z");
const fresh = "2026-12-14T16:00:00.000Z";
const expired = "2026-12-14T08:00:00.000Z";

describe("resolveBacklinksPageEntry", () => {
  it("requires exact normalized identity for explicit targets and avoids subdomain shadowing", () => {
    const recentTargets = [
      { cachedUntil: fresh, target: "blog.example.com", targetScope: "site" as const },
      { cachedUntil: fresh, target: "example.com", targetScope: "site" as const },
    ];
    const resolved = resolveBacklinksPageEntry({
      defaultTarget: "example.com",
      explicitTarget: "example.com",
      now,
      recentTargets,
    });
    expect(resolved.initialTarget).toBe("example.com");
    expect(resolved.matchedRecent?.target).toBe("example.com");

    const blogOnly = resolveBacklinksPageEntry({
      defaultTarget: "example.com",
      explicitTarget: "shop.example.com",
      now,
      recentTargets,
    });
    expect(blogOnly.initialTarget).toBe("shop.example.com");
    expect(blogOnly.matchedRecent).toBeNull();
  });

  it("preserves path case, normalizes trailing slashes, and aligns protocol root URLs to page scope", () => {
    const recentTargets = [
      { cachedUntil: fresh, target: "https://example.com/Docs", targetScope: "page" as const },
      { cachedUntil: fresh, target: "https://example.com/", targetScope: "page" as const },
    ];
    expect(
      resolveBacklinksPageEntry({
        defaultTarget: "example.com",
        explicitTarget: "https://example.com/Docs/",
        now,
        recentTargets,
        requestedScope: "page",
      }).matchedRecent?.target,
    ).toBe("https://example.com/Docs");

    expect(
      resolveBacklinksPageEntry({
        defaultTarget: "example.com",
        explicitTarget: "https://example.com/docs",
        now,
        recentTargets,
        requestedScope: "page",
      }).matchedRecent,
    ).toBeNull();

    const rootProtocol = resolveBacklinksPageEntry({
      defaultTarget: "example.com",
      explicitTarget: "https://example.com/",
      now,
      recentTargets,
    });
    expect(rootProtocol.initialScope).toBe("page");
    expect(rootProtocol.matchedRecent?.target).toBe("https://example.com/");
  });

  it("prefers exact default host over newer subdomain and skips expired cache", () => {
    const recentTargets = [
      { cachedUntil: expired, target: "example.com", targetScope: "site" as const },
      { cachedUntil: fresh, target: "blog.example.com", targetScope: "site" as const },
    ];
    const onlySub = resolveBacklinksPageEntry({
      defaultTarget: "example.com",
      explicitTarget: "",
      now,
      recentTargets,
    });
    expect(onlySub.matchedRecent?.target).toBe("blog.example.com");

    const withExact = resolveBacklinksPageEntry({
      defaultTarget: "example.com",
      explicitTarget: "",
      now,
      recentTargets: [
        { cachedUntil: fresh, target: "blog.example.com", targetScope: "site" as const },
        { cachedUntil: fresh, target: "example.com", targetScope: "site" as const },
      ],
    });
    expect(withExact.matchedRecent?.target).toBe("example.com");
  });
});
