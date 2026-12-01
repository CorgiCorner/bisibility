"use client";

import { useSectionDisclosure } from "@/components/keyword-detail-history/section-disclosure";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { ProviderActionHandlers, ProviderTrafficSyncResult } from "@/lib/integrations/types";
import { appPath } from "@/lib/routing/app-path";
import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { KeywordAnalyticsSources } from "./KeywordAnalyticsSources";
import { KeywordTrafficEmptyPanel } from "./KeywordTrafficEmptyPanel";
import { KeywordTrafficHeader } from "./KeywordTrafficHeader";

function resultState(result: ProviderTrafficSyncResult) {
  const succeeded = result.runs.filter((run) =>
    ["succeeded_with_data", "succeeded_empty"].includes(run.status),
  ).length;
  if (succeeded > 0) {
    if (succeeded < result.runs.length) return "partial";
    return result.keywordSnapshots + result.pageSnapshots > 0 ? "updated" : "empty";
  }
  if (result.runs.some((run) => run.status === "skipped_needs_reauth")) return "reconnect";
  if (result.runs.some((run) => run.status === "deferred_rate_limit")) return "rateLimited";
  return result.runs.some((run) => run.status === "failed") ? "failed" : "unavailable";
}

export function KeywordTrafficSync({
  canSync = false,
  connected,
  connectedProviders = [],
  hasData = false,
  projectRef,
  syncAction,
}: Readonly<{
  canSync?: boolean;
  connected: boolean;
  connectedProviders?: readonly string[];
  hasData?: boolean;
  projectRef: string;
  syncAction?: ProviderActionHandlers["syncProjectTraffic"];
}>) {
  const t = useTranslations("projectRankTracker.keywordDetail.traffic.sync");
  const router = useRouter();
  const { readOnly, readOnlyReason } = useProjectWriteMode();
  const inFlight = useRef(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ReturnType<typeof resultState> | null>(null);

  function sync() {
    if (!canSync || !connected || readOnly || !syncAction || pending || inFlight.current) return;
    inFlight.current = true;
    setResult(null);
    startTransition(async () => {
      try {
        setResult(resultState(await syncAction({ projectId: projectRef })));
        router.refresh();
      } catch {
        setResult("failed");
      } finally {
        inFlight.current = false;
      }
    });
  }

  const { open, toggle } = useSectionDisclosure("analytics");
  const messages = {
    updated: t("updated"),
    empty: t("empty"),
    partial: t("partial"),
    failed: t("failed"),
    reconnect: t("reconnect"),
    rateLimited: t("rateLimited"),
    unavailable: t("unavailable"),
  };
  const needsAttention = result && !["updated", "empty"].includes(result);
  return (
    <Card className="rounded-card" size="lg">
      <KeywordTrafficHeader
        title={t("title")}
        help={connected ? t("hint") : undefined}
        open={open}
        toggle={toggle}
        actions={
          canSync && connected && syncAction ? (
            <Button
              disabled={readOnly}
              loading={pending}
              loadingLabel={t("pending")}
              onClick={sync}
              size="sm"
              startIcon={<ArrowClockwiseIcon aria-hidden size={15} weight="regular" />}
              title={readOnlyReason ?? undefined}
              variant="secondary"
            >
              {t("action")}
            </Button>
          ) : null
        }
      />
      <div className="-mx-5 mt-4 border-t border-border px-5" hidden={!open}>
        <KeywordAnalyticsSources connectedProviders={connectedProviders} />
        {connected && !hasData && result === null ? (
          <KeywordTrafficEmptyPanel>
            <p className="m-0 text-[13.5px] font-medium text-fg">{t("noData")}</p>
          </KeywordTrafficEmptyPanel>
        ) : null}
        {result ? (
          <p
            className="mb-0 mt-3 text-[13px] leading-5 text-fg"
            role={needsAttention ? "alert" : "status"}
          >
            {messages[result]}
          </p>
        ) : null}
        {needsAttention ? (
          <Link
            className="mt-2 inline-flex text-[12px] font-semibold text-accent-text hover:underline"
            href={appPath(projectRef, "providers")}
          >
            {t("integrations")}
          </Link>
        ) : null}
      </div>
    </Card>
  );
}
