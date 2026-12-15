"use client";

import { DomainOverviewResults } from "@/components/domain-overview/DomainOverviewResults";
import type { StoredDomainOverviewResult } from "@/lib/domain-overview/stored";
import type { ProjectRef } from "@/lib/routing/app-path";
import { StoredResearchEmpty } from "./StoredResearchEmpty";

export function StoredDomainOverviewView({
  archive,
  projectDomain,
  projectRef = "",
  result,
}: Readonly<{
  archive?: boolean;
  projectDomain?: string;
  projectRef?: ProjectRef | "";
  result: StoredDomainOverviewResult | null;
}>) {
  if (!result) return <StoredResearchEmpty module="domainOverview" />;
  const { history, keywords, pages, ...report } = result;
  return (
    <DomainOverviewResults
      history={history}
      historyError={false}
      historyLoading={false}
      projectDomain={projectDomain}
      projectRef={projectRef}
      readOnly
      report={report}
      storedFreshness={{ ...result, archive }}
      storedModules={{ keywords, pages }}
      tableError={null}
      tableFetchedCount={{
        keywords: keywords?.rows.length ?? 0,
        pages: pages?.rows.length ?? 0,
      }}
      tableHasMore={{ keywords: false, pages: false }}
      tableLoading={null}
    />
  );
}
