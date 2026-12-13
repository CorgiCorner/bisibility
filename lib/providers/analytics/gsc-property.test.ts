import { describe, expect, it } from "vitest";
import { normalizeGscProperty, parseGscProperty, redactGscCreatorProfiles } from "./gsc-property";

describe("normalizeGscProperty", () => {
  it("maps a bare domain to Google's canonical domain-property id", () => {
    expect(normalizeGscProperty("example.com")).toBe("sc-domain:example.com");
  });

  it("keeps canonical domain ids and canonicalizes URL-prefix properties", () => {
    expect(normalizeGscProperty("sc-domain:Example.com/")).toBe("sc-domain:example.com");
    expect(normalizeGscProperty("https://example.com")).toBe("https://example.com/");
    expect(normalizeGscProperty("https://example.com/blog")).toBe("https://example.com/blog/");
  });
  it("classifies a creator id without giving it a website host", () => {
    const profile = "sc-creator-profile:example.com/user/Handle/";
    expect(normalizeGscProperty(profile)).toBe(profile);
    expect(parseGscProperty(profile)).toEqual({ kind: "platform", value: profile });
  });
});

describe("redactGscCreatorProfiles", () => {
  it.each([
    ["property=sc-creator-profile:example.com/handle", "property="],
    ["property=sc-creator-profile%3Aexample.com%2Fhandle", "property="],
    [
      "returnPath=%2Fx%3Fproperty%3Dsc-creator-profile%253Ayoutube.com%252Fh",
      "returnPath=%2Fx%3Fproperty%3D",
    ],
    ["sites%2Fsc-creator-profile%3Ayoutube.com", "sites%2F"],
    ["sites%252fSC-CREATOR-PROFILE%253aexample.com%252Fhandle", "sites%252f"],
    ["property%25253Dsc-creator-profile%25253Aexample.org%25252Fhandle", "property%25253D"],
    ["property%253Dsc-creator-profile%253Aexample.org%252Fhandle", "property%253D"],
  ])("redacts the identifier in %s", (input, precedingText) => {
    expect(redactGscCreatorProfiles(input)).toBe(`${precedingText}sc-creator-profile:<redacted>`);
  });

  it.each([
    "property=sc-domain:example.com",
    "sites%2Fhttps%3A%2F%2Fexample.com",
    "other-sc-creator-profile:example.com/handle",
    "xsc-creator-profile%3Aexample.com",
    "sc-creator-profile",
  ])("leaves %s intact", (input) => {
    expect(redactGscCreatorProfiles(input)).toBe(input);
  });
});
