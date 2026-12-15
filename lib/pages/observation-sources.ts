import { canonicalProjectHost, pagePathForProject } from "./page-path";
import type { ProjectPageSourceKind } from "./types";

type StampEntry = {
  detail: Record<string, unknown> | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  source: ProjectPageSourceKind;
};

function detailObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return { ...value };
}

export function addSecondaryPageObservations(input: {
  add: (path: string | null, stamp: StampEntry) => void;
  backlinkTargets?: { firstSeenAt: Date; lastSeenAt: Date; url: string }[];
  domain: string;
  domainOverviewSnapshots?: {
    fetchedAt: Date;
    relevantPages: unknown;
    scope?: string;
    target: string;
  }[];
}) {
  const projectHost = canonicalProjectHost(input.domain);
  for (const snapshot of input.domainOverviewSnapshots ?? []) {
    const targetHost = canonicalProjectHost(snapshot.target);
    if (!projectHost || !targetHost || targetHost !== projectHost) continue;
    const relevant = detailObject(snapshot.relevantPages);
    const rows = Array.isArray(relevant?.rows) ? relevant.rows : [];
    for (const entry of rows) {
      const row = detailObject(entry);
      if (!row) continue;
      const explicitUrl = typeof row.url === "string" && row.url.trim() ? row.url.trim() : null;
      const rawPath = typeof row.path === "string" ? row.path.trim() : "";
      const candidate =
        explicitUrl ??
        (rawPath && (/^https?:\/\//i.test(rawPath) || snapshot.scope === "subdomain")
          ? rawPath
          : null);
      if (!candidate) continue;
      const path = pagePathForProject(input.domain, candidate);
      if (!path) continue;
      input.add(path, {
        detail: null,
        firstSeenAt: snapshot.fetchedAt,
        lastSeenAt: snapshot.fetchedAt,
        source: "domain_overview",
      });
    }
  }

  for (const target of input.backlinkTargets ?? []) {
    input.add(pagePathForProject(input.domain, target.url), {
      detail: null,
      firstSeenAt: target.firstSeenAt,
      lastSeenAt: target.lastSeenAt,
      source: "backlinks",
    });
  }
}
