"use client";

import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import { capacityActionClient } from "@/lib/capacity/action";
import type { TrackedCompetitor } from "@/lib/competitors/serp-comparison";
import { domainMatches, normalizeDomain } from "@/lib/domains/normalize";
import { appPath } from "@/lib/routing/app-path";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type AddSerpCompetitorAction = (input: {
  domain: string;
  projectId: string;
}) => Promise<unknown>;

const CAPACITY_CODES = new Set([
  "plan_limit_reached",
  "subscription_required",
  "activation_required",
]);

function extractErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  return "code" in error && typeof error.code === "string" ? error.code : undefined;
}

export function SerpRowCompetitorControl({
  addCompetitorAction,
  allTrackedCompetitorDomains = [],
  canCreateCompetitor = false,
  competitor,
  competitorLabel,
  domain,
  locallyTracked,
  onTracked,
  ownDomain,
  projectRef,
  rowTracked = false,
  trackLabel,
  trackingLabel,
  yourSiteLabel,
}: Readonly<{
  addCompetitorAction?: AddSerpCompetitorAction;
  allTrackedCompetitorDomains?: readonly string[];
  canCreateCompetitor?: boolean;
  competitor?: TrackedCompetitor;
  competitorLabel: string;
  domain: string;
  locallyTracked: ReadonlySet<string>;
  onTracked: (domain: string) => void;
  ownDomain?: string;
  projectRef?: string;
  rowTracked?: boolean;
  trackLabel: string;
  trackingLabel: string;
  yourSiteLabel: string;
}>) {
  const router = useRouter();
  const { readOnly } = useProjectWriteMode();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isOwn =
    Boolean(rowTracked) || Boolean(ownDomain && domain && domainMatches(domain, ownDomain));
  if (isOwn) {
    return (
      <span className="rounded-full border border-accent-solid px-2.5 py-1 font-sans tabular-nums text-[10px] font-medium text-accent-text">
        {yourSiteLabel}
      </span>
    );
  }

  const normalized = normalizeDomain(domain);
  const isTracked =
    Boolean(competitor) ||
    Boolean(
      normalized &&
        (locallyTracked.has(normalized) || allTrackedCompetitorDomains.includes(normalized)),
    );

  if (isTracked) {
    const rivalTarget = competitor?.domain ?? normalized;
    const pillClass =
      "rounded-full border border-accent-solid px-2.5 py-1 font-sans tabular-nums text-[10px] font-medium text-accent-text";
    if (projectRef && rivalTarget) {
      return (
        <Link
          className={`${pillClass} hover:underline`}
          href={`${appPath(projectRef, "competitors")}?tab=gap&view=&rival=${encodeURIComponent(rivalTarget)}`}
        >
          {competitorLabel}
        </Link>
      );
    }
    return <span className={pillClass}>{competitorLabel}</span>;
  }

  if (!canCreateCompetitor || readOnly || !projectRef || !normalized || !addCompetitorAction) {
    return null;
  }

  async function handleTrack() {
    if (!projectRef || !normalized || !addCompetitorAction || pending) return;
    setPending(true);
    setErrorMessage(null);
    try {
      await capacityActionClient(addCompetitorAction as never)({
        domain: normalized,
        projectId: projectRef,
      });
      onTracked(normalized);
      router.refresh();
    } catch (error) {
      const code = extractErrorCode(error);
      if (!code || !CAPACITY_CODES.has(code)) {
        setErrorMessage(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        disabled={pending}
        onClick={() => void handleTrack()}
        size="xs"
        type="button"
        variant="secondary"
      >
        {pending ? trackingLabel : trackLabel}
      </Button>
      {errorMessage ? (
        <span className="max-w-[160px] text-right text-[10.5px] text-red-text" role="alert">
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}
