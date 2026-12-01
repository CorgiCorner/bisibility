import { describe, expect, it } from "vitest";
import {
  bisibilityErrorHelpKey,
  providerErrorHelpKey,
  providerStatusFromSavedMessage,
} from "./error-glossary";

describe("check error glossary", () => {
  it("resolves provider statuses only in the proper namespace", () => {
    expect(providerErrorHelpKey("dataforseo", "task", "40101")).toBe("searchEngineError");
    expect(providerErrorHelpKey("dataforseo", "http", "40101")).toBeUndefined();
    expect(providerErrorHelpKey("serpapi", "task", "40101")).toBeUndefined();
    expect(providerErrorHelpKey("serpapi", "http", "429")).toBe("serpApiRequestLimit");
    expect(providerErrorHelpKey("other", "http", "429")).toBeUndefined();
    expect(bisibilityErrorHelpKey("provider_transient")).toBe("temporaryFailure");
    expect(bisibilityErrorHelpKey("constructor")).toBeUndefined();
  });

  it("recognizes the canonical DataForSEO message without guessing other codes", () => {
    expect(providerStatusFromSavedMessage("dataforseo", " Internal SE Server Error. ")).toBe(
      "40101",
    );
    expect(providerStatusFromSavedMessage("serpapi", "Internal SE Server Error.")).toBeNull();
    expect(
      providerStatusFromSavedMessage("dataforseo", "Internal SE Server Error. Payment required."),
    ).toBeNull();
    expect(providerStatusFromSavedMessage("dataforseo", "Internal Error.")).toBeNull();
  });
});
