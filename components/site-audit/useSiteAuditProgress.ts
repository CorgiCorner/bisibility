"use client";

import type { SavedSiteAudit } from "@/lib/site-audit/schema";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

type ReadAudit = (input: { projectId: string; reportId: string }) => Promise<SavedSiteAudit | null>;
type ReadProgress = (input: {
  projectId: string;
  reportId: string;
}) => Promise<NonNullable<SavedSiteAudit["run"]> | null>;
const key = (projectId: string, reportId: string | undefined) =>
  ["site-audit", projectId, reportId] as const;
const active = (run: SavedSiteAudit["run"] | null) =>
  run?.state === "queued" || run?.state === "running";

export function useSiteAuditProgress(input: {
  projectId: string;
  initial: SavedSiteAudit | null;
  paused: boolean;
  readAction: ReadAudit;
  progressAction?: ReadProgress;
}) {
  const { projectId, initial, paused, readAction, progressAction } = input;
  const client = useQueryClient();
  const [selected, select] = useState(initial);
  const [jitter] = useState(() => Math.floor(Math.random() * 750));
  const reportId = selected?.id;
  const queryKey = key(projectId, reportId);
  const readReport = async ({ signal }: { signal: AbortSignal }) => {
    if (!reportId) return null;
    const next = await readAction({ projectId, reportId });
    signal.throwIfAborted();
    if (!next || next.id === reportId) return next;
    return client.getQueryData<SavedSiteAudit>(queryKey) ?? null;
  };
  const query = useQuery({
    queryKey,
    async queryFn({ signal }) {
      if (!reportId || !progressAction) return readReport({ signal });
      const current = client.getQueryData<SavedSiteAudit>(queryKey);
      if (!current) return readReport({ signal });
      const run = await progressAction({ projectId, reportId });
      signal.throwIfAborted();
      return run && active(run) ? { ...current, run } : readReport({ signal });
    },
    initialData: selected,
    enabled: Boolean(reportId) && !paused && active(selected?.run),
    staleTime: Infinity,
    refetchInterval(current) {
      const run = current.state.data?.run;
      if (paused || !active(run)) return false;
      if (!progressAction) return 3_000;
      const interval = run?.state === "queued" ? 6_000 : 3_000;
      return Math.min(30_000, interval * 2 ** current.state.fetchFailureCount) + jitter;
    },
    refetchIntervalInBackground: false,
    retry: false,
  });
  return {
    saved: query.data,
    setSaved(next: SavedSiteAudit) {
      void client.cancelQueries({ queryKey: key(projectId, next.id), exact: true });
      client.setQueryData(key(projectId, next.id), next);
      select(next);
    },
    cancelPending: () => client.cancelQueries({ queryKey, exact: true }),
    async refresh() {
      await client.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
      return client.fetchQuery({ queryKey, queryFn: readReport, staleTime: 0 });
    },
  };
}
