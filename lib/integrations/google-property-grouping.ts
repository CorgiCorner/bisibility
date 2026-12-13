import type { ArchivedGoogleProperty, GooglePropertyOption } from "@/lib/integrations/types";
import { gscPropertyLabel, parseGscProperty } from "@/lib/providers/analytics/gsc-property";

export function googlePropertyDisplayName(value: string) {
  const property = parseGscProperty(value);
  return property ? gscPropertyLabel(property) : value;
}

function normalizedHost(value: string) {
  const property = parseGscProperty(value);
  if (property?.kind === "domain") return property.domain;
  return property?.kind === "url-prefix" ? property.url.hostname : "";
}

export function googlePropertyMatchesDomain(value: string, domain: string) {
  const projectDomain = domain
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
  const host = normalizedHost(value).replace(/^www\./, "");
  return Boolean(
    projectDomain && host && (host === projectDomain || host.endsWith(`.${projectDomain}`)),
  );
}

export function defaultGoogleProperty(input: {
  preferred?: string | null;
  options: readonly GooglePropertyOption[];
  projectDomain: string;
}): string {
  if (input.preferred && input.options.some((option) => option.value === input.preferred)) {
    return input.preferred;
  }
  const matching = input.options.filter((option) =>
    googlePropertyMatchesDomain(option.value, input.projectDomain),
  );
  return (
    matching.find((option) => option.kind === "domain")?.value ??
    matching[0]?.value ??
    input.options[0]?.value ??
    ""
  );
}

export function groupGoogleProperties(input: {
  activeValue?: string;
  archived: readonly ArchivedGoogleProperty[];
  options: readonly GooglePropertyOption[];
  projectDomain: string;
}) {
  const liveByValue = new Map(input.options.map((option) => [option.value, option]));
  const used = new Set<string>();
  const active = input.activeValue ? liveByValue.get(input.activeValue) : undefined;
  if (input.activeValue) used.add(input.activeValue);
  const archived = input.archived.flatMap((entry) => {
    if (used.has(entry.value)) return [];
    used.add(entry.value);
    const live = liveByValue.get(entry.value);
    return [
      {
        ...entry,
        available: Boolean(live),
        ...(live ? { label: live.label, permissionLevel: live.permissionLevel } : {}),
      },
    ];
  });
  const available = input.options.filter((option) => {
    if (used.has(option.value)) return false;
    used.add(option.value);
    return true;
  });
  return {
    active,
    archived,
    matching: available.filter((option) =>
      googlePropertyMatchesDomain(option.value, input.projectDomain),
    ),
    other: available.filter(
      (option) => !googlePropertyMatchesDomain(option.value, input.projectDomain),
    ),
  };
}
