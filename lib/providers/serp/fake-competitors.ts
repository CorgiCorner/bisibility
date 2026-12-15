import type { OrganicCompetitorsResult } from "@/lib/providers/types";

export function fakeOrganicCompetitors(input: {
  limit: number;
  target: string;
}): OrganicCompetitorsResult {
  const host = input.target.replace(/^www\./, "").toLowerCase();
  const baseRows = [
    {
      avgPosition: 9.4,
      domain: `comp-one-${host.split(".")[0]}.com`,
      estimatedTraffic: 4200,
      etv: 4200,
      intersections: 185,
      organicKeywords: 920,
      visibilityOverlapPct: 38.5,
    },
    {
      avgPosition: 14.1,
      domain: `comp-two-${host.split(".")[0]}.io`,
      estimatedTraffic: 2150,
      etv: 2150,
      intersections: 112,
      organicKeywords: 610,
      visibilityOverlapPct: 24.0,
    },
    {
      avgPosition: 18.7,
      domain: `alt-${host.split(".")[0]}.co`,
      estimatedTraffic: 940,
      etv: 940,
      intersections: 64,
      organicKeywords: 340,
      visibilityOverlapPct: 13.5,
    },
  ].filter((row) => row.domain !== host);
  return {
    costCents: 0,
    rows: baseRows.slice(0, input.limit),
    totalCount: baseRows.length,
  };
}
