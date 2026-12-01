"use client";

import type {
  ProviderActionHandlers,
  ProviderTestResult,
  ProviderTrafficSyncResult,
} from "@/lib/integrations/types";
import { useState } from "react";

/** A sync outcome; an activation refusal also carries the activation action. */
export type ProviderSyncResult = ProviderTestResult & { activationRequired?: boolean };

const demoTrafficSync = async (): Promise<ProviderTrafficSyncResult> => ({
  connections: 1,
  keywordSnapshots: 12,
  pageSnapshots: 4,
  runs: [{ status: "succeeded_with_data" }],
});

export function useProviderTrafficSync({
  messages,
  projectId,
  readOnly,
  syncProjectTraffic = demoTrafficSync,
}: {
  messages: {
    activationRequired: string;
    failed: string;
    noSource: string;
    updated: (keywords: number, pages: number) => string;
  };
  projectId?: string;
  readOnly: boolean;
  syncProjectTraffic?: ProviderActionHandlers["syncProjectTraffic"];
}) {
  const [syncPending, setSyncPending] = useState(false);
  const [syncResult, setSyncResult] = useState<ProviderSyncResult | null>(null);
  // A refused sync stays refused until the plan changes, so the control is not offered again.
  const [syncBlocked, setSyncBlocked] = useState(false);

  async function handleTrafficSync() {
    if (readOnly || syncBlocked) return;
    setSyncPending(true);
    setSyncResult(null);
    try {
      const result = await syncProjectTraffic({ projectId: projectId ?? "prj_storybook" });
      if (result.refusal) {
        setSyncBlocked(true);
        setSyncResult({
          activationRequired: true,
          message: messages.activationRequired,
          ok: false,
        });
        return;
      }
      const failures = result.runs.filter((run) => run.status === "failed").length;
      setSyncResult({
        message:
          failures > 0 && result.connections === 0
            ? messages.noSource
            : messages.updated(result.keywordSnapshots, result.pageSnapshots),
        ok: failures === 0 || result.connections > 0,
      });
    } catch (error) {
      setSyncResult({
        message: error instanceof Error ? error.message : messages.failed,
        ok: false,
      });
    } finally {
      setSyncPending(false);
    }
  }
  return { handleTrafficSync, syncBlocked, syncPending, syncResult };
}
