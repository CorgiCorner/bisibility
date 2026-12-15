import type { ReferringDomainRow } from "@/lib/providers/types";

export type ReferringDomainSortKey =
  | "backlinks"
  | "dofollowBacklinks"
  | "domain"
  | "firstSeen"
  | "rank"
  | "referringPages"
  | "spamScore";

export const REFERRING_DOMAINS_COLUMNS: readonly {
  align: "left" | "right";
  key: ReferringDomainSortKey;
  labelKey: "backlinks" | "dofollow" | "domain" | "firstSeen" | "pages" | "rank" | "spam";
}[] = [
  { align: "left", key: "domain", labelKey: "domain" },
  { align: "right", key: "rank", labelKey: "rank" },
  { align: "right", key: "backlinks", labelKey: "backlinks" },
  { align: "right", key: "dofollowBacklinks", labelKey: "dofollow" },
  { align: "right", key: "referringPages", labelKey: "pages" },
  { align: "right", key: "spamScore", labelKey: "spam" },
  { align: "right", key: "firstSeen", labelKey: "firstSeen" },
];

export function compareReferringDomains(
  a: ReferringDomainRow,
  b: ReferringDomainRow,
  key: ReferringDomainSortKey,
  dir: "asc" | "desc",
) {
  const sign = dir === "asc" ? 1 : -1;
  if (key === "domain") return a.domain.localeCompare(b.domain) * sign;
  if (key === "firstSeen") return (a.firstSeen ?? "").localeCompare(b.firstSeen ?? "") * sign;
  const diff = a[key] - b[key];
  return diff !== 0 ? diff * sign : a.domain.localeCompare(b.domain);
}
