import {
  type GscPlatformProperty,
  hasGscCreatorProfilePrefix,
  isGscPlatform,
} from "./gsc-property";

export type GoogleSite = {
  permissionLevel: string;
  siteUrl: string;
  platformProperty?: GscPlatformProperty;
};

export type GoogleSitesResponse = {
  siteEntry?: Array<{
    permissionLevel?: unknown;
    siteUrl?: unknown;
    platformProperty?: { handle?: unknown; platform?: unknown } | null;
  }>;
};

export function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function normalizeGoogleSites(data: GoogleSitesResponse): GoogleSite[] {
  return (data.siteEntry ?? []).flatMap((entry) => {
    const siteUrl = stringValue(entry.siteUrl);
    if (!siteUrl) return [];
    const platform = entry.platformProperty?.platform;
    const handle = stringValue(entry.platformProperty?.handle);
    return [
      {
        permissionLevel: stringValue(entry.permissionLevel) ?? "",
        siteUrl,
        ...(hasGscCreatorProfilePrefix(siteUrl) && isGscPlatform(platform)
          ? { platformProperty: { platform, ...(handle ? { handle } : {}) } }
          : {}),
      },
    ];
  });
}
