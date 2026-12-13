import { describe, expect, it } from "vitest";
import { gscPropertyOptions } from "./google-property-options";

describe("gscPropertyOptions", () => {
  it("lists verified platforms separately and keeps the original creator identifiers", () => {
    const options = gscPropertyOptions([
      { permissionLevel: "siteOwner", siteUrl: "https://blog.example.com/" },
      { permissionLevel: "siteUnverifiedUser", siteUrl: "sc-domain:unverified.example.com" },
      {
        permissionLevel: "siteOwner",
        siteUrl: "sc-creator-profile:example.com/channel/ChannelId",
        platformProperty: { platform: "youtube", handle: "@Creator" },
      },
      {
        permissionLevel: "siteFullUser",
        siteUrl: "sc-creator-profile:example.org/user/Example",
        platformProperty: { platform: "tiktok" },
      },
      { permissionLevel: "siteOwner", siteUrl: "sc-domain:example.com" },
      { permissionLevel: "siteOwner", siteUrl: "sc-creator-profile:example.com" },
      { permissionLevel: "siteUnverifiedUser", siteUrl: "sc-creator-profile:example.com/@Hidden" },
      { permissionLevel: "siteRestrictedUser", siteUrl: "http://app.example.com/" },
    ]);

    expect(options).toEqual([
      {
        kind: "domain",
        label: "example.com",
        permissionLevel: "siteOwner",
        value: "sc-domain:example.com",
      },
      {
        kind: "url-prefix",
        label: "http://app.example.com/",
        permissionLevel: "siteRestrictedUser",
        value: "http://app.example.com/",
      },
      {
        kind: "url-prefix",
        label: "https://blog.example.com/",
        permissionLevel: "siteOwner",
        value: "https://blog.example.com/",
      },
      {
        kind: "platform",
        label: "TikTok · Example",
        permissionLevel: "siteFullUser",
        value: "sc-creator-profile:example.org/user/Example",
      },
      {
        kind: "platform",
        label: "YouTube · @Creator",
        permissionLevel: "siteOwner",
        value: "sc-creator-profile:example.com/channel/ChannelId",
      },
    ]);
  });
});
