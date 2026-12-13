import type { GooglePropertyOption } from "@/lib/integrations/types";
import type { Ga4PropertySummary, GoogleSite } from "./google-client";
import { gscPropertyLabel, parseGscProperty } from "./gsc-property";

const PROPERTY_ORDER = { domain: 0, "url-prefix": 1, platform: 2, ga4: 3 } as const;

export function gscPropertyOption(site: GoogleSite): GooglePropertyOption | null {
  const property = parseGscProperty(site.siteUrl);
  return property && site.permissionLevel !== "siteUnverifiedUser"
    ? {
        kind: property.kind,
        label: gscPropertyLabel(property, site.platformProperty),
        permissionLevel: site.permissionLevel,
        value: property.value,
      }
    : null;
}

export function gscPropertyOptions(sites: readonly GoogleSite[]): GooglePropertyOption[] {
  return sites
    .map(gscPropertyOption)
    .filter((option) => option !== null)
    .sort((left, right) => {
      const kindDelta = PROPERTY_ORDER[left.kind] - PROPERTY_ORDER[right.kind];
      return kindDelta || left.label.localeCompare(right.label);
    });
}

export function ga4PropertyOptions(
  properties: readonly Ga4PropertySummary[],
): GooglePropertyOption[] {
  return properties
    .map((property) => ({
      kind: "ga4" as const,
      label: `${property.displayName} (${property.propertyId})`,
      permissionLevel: property.accountDisplayName,
      value: property.propertyId,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}
