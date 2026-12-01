"use client";

import { Button } from "@/components/ui/Button";
import { type CapacityFailure, capacityActionClient } from "@/lib/capacity/action";
import { auditFailureReason } from "@/lib/site-audit/failure";
import {
  auditIssueRule,
  type SiteAuditIssuePage,
  type SiteAuditRule,
} from "@/lib/site-audit/issue-overview";
import type {
  SiteAuditRecheckInput,
  SiteAuditRecheckProgress,
} from "@/lib/site-audit/recheck-contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

type RecheckRequest = SiteAuditRecheckInput & { projectId: string };

export type SiteAuditRecheckActions = {
  read: (input: RecheckRequest) => Promise<SiteAuditRecheckProgress | null>;
  start?: (input: RecheckRequest) => Promise<SiteAuditRecheckProgress | CapacityFailure | null>;
};

export function SiteAuditIssueEvidence({
  finding,
  rule,
  recheck,
}: Readonly<{
  finding: SiteAuditIssuePage;
  rule: SiteAuditRule;
  recheck?: { actions: SiteAuditRecheckActions; request: RecheckRequest };
}>) {
  const t = useTranslations("projectSiteAudit");
  const { page, brokenLinks } = finding;
  const issue = page.issues.find((issue) => auditIssueRule(issue, page.status) === rule);
  const observed =
    rule === "noindex" && page.robots
      ? page.robots
      : rule === "fetch_failed" && issue
        ? t(`fetchReasons.${auditFailureReason(issue.message)}`)
        : issue?.message;
  const source = URL.canParse(page.finalUrl) ? new URL(page.finalUrl) : null;
  const sourceHref =
    source && ["http:", "https:"].includes(source.protocol) && !source.username && !source.password
      ? source.href
      : undefined;
  const sourceLink = sourceHref ? (
    <Button href={sourceHref} target="_blank" rel="noopener noreferrer" size="xs" variant="outline">
      {t("findings.openSource")}
    </Button>
  ) : null;
  return (
    <div className="grid gap-4 text-ui-body">
      <p className="m-0 break-all font-mono text-ui-caption">{page.url}</p>
      <dl className="m-0 grid gap-4">
        <div>
          <dt className="font-medium">{t("findings.observed")}</dt>
          <dd className="m-0 mt-1 text-fg-muted">{observed}</dd>
          {rule === "broken_internal_link" && brokenLinks.length ? (
            <ul className="mt-2 grid gap-1 pl-4">
              {brokenLinks.map(({ url, status }) => (
                <li className="break-all" key={url}>
                  {url} · HTTP {status}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div>
          <dt className="font-medium">{t("findings.whatToCheck")}</dt>
          <dd className="m-0 mt-1 text-fg-muted">{t(`findings.guidance.${rule}`)}</dd>
        </div>
      </dl>
      {recheck && rule !== "other" ? (
        <RecheckControls {...recheck}>{sourceLink}</RecheckControls>
      ) : sourceLink ? (
        <div>{sourceLink}</div>
      ) : null}
    </div>
  );
}

function RecheckControls({
  actions,
  request,
  children,
}: Readonly<{
  actions: SiteAuditRecheckActions;
  request: RecheckRequest;
  children: ReactNode;
}>) {
  const t = useTranslations("projectSiteAudit");
  const format = useFormatter();
  const client = useQueryClient();
  const queryKey = ["site-audit-recheck", request];
  const status = useQuery({
    queryKey,
    queryFn: () => actions.read(request),
    refetchInterval: ({ state }) => (isActive(state.data) ? 3000 : false),
  });
  const start = useMutation({
    mutationFn: async () => (actions.start ? capacityActionClient(actions.start)(request) : null),
    onSuccess(value) {
      if (!value) return;
      client.setQueryData(queryKey, value);
      void client.invalidateQueries({ queryKey });
    },
  });
  const pending = start.isPending || isActive(status.data);
  const unavailable = pending || status.isPending;
  // Fade in only a result that arrives after a check this view watched; a stored result stays still.
  const [watchedCheck, setWatchedCheck] = useState(false);
  if (pending && !watchedCheck) setWatchedCheck(true);
  const result = status.data?.result;
  const state = result?.state ?? (status.data?.state === "not_checked" ? "not_checked" : null);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {actions.start ? (
          <Button
            variant="outline"
            size="xs"
            aria-busy={pending || undefined}
            aria-disabled={unavailable || undefined}
            onClick={() => {
              if (unavailable) return;
              setWatchedCheck(true);
              start.mutate();
            }}
          >
            {t(pending ? "recheck.running" : "recheck.action")}
          </Button>
        ) : null}
      </div>
      {pending ? (
        <div aria-hidden className="min-h-11" />
      ) : state ? (
        <div
          className={
            watchedCheck ? `grid min-h-11 gap-1 ${resultArrivalClass}` : "grid min-h-11 gap-1"
          }
          role="status"
        >
          <strong>{t(`recheck.${state}`)}</strong>
          {result && (
            <span className="text-ui-caption text-fg-muted">
              {format.dateTime(new Date(result.checkedAt), {
                dateStyle: "medium",
                timeStyle: "short",
              })}
              {result.observedStatus !== null ? ` · HTTP ${result.observedStatus}` : null}
            </span>
          )}
        </div>
      ) : null}
      {start.isError || status.isError || (start.isSuccess && !start.data) ? (
        <p className="m-0 text-ui-caption text-red-text" role="alert">
          {t("recheck.error")}
        </p>
      ) : null}
    </div>
  );
}

// Opacity-only entrance on insertion; re-renders of the same node (polling, refetch) do not replay it.
const resultArrivalClass =
  "transition-opacity duration-[var(--motion-tooltip)] ease-[var(--ease-out)] starting:opacity-0 motion-reduce:transition-none";

function isActive(progress: SiteAuditRecheckProgress | null | undefined) {
  return progress?.state === "queued" || progress?.state === "running";
}
