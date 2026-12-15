"use client";

import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import { presentSafeActionError } from "@/components/keywords/safe-action-error";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import { PillBadge } from "@/components/ui/Pill";
import { capacityActionClient } from "@/lib/capacity/action";
import { normalizeDomain } from "@/lib/domains/normalize";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { GlobeIcon as Globe } from "@phosphor-icons/react/dist/csr/Globe";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { UsersThreeIcon as UsersThree } from "@phosphor-icons/react/dist/csr/UsersThree";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

export type DomainContextModule = "domain-overview" | "backlinks" | "competitors";

function normalizeHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const withProtocol = /^https?:\/\//iu.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProtocol).hostname.replace(/\/+$/u, "") || null;
  } catch {
    return trimmed.replace(/^https?:\/\//iu, "").split("/")[0] || null;
  }
}

export function DomainModuleSwitcher({
  active,
  addCompetitorAction,
  canTrackCompetitor = false,
  competitorDomains = [],
  projectDomain,
  projectRef,
  target,
}: Readonly<{
  active: DomainContextModule;
  addCompetitorAction?: (input: { domain: string; projectId: string }) => Promise<unknown>;
  canTrackCompetitor?: boolean;
  competitorDomains?: readonly string[];
  projectDomain?: string | null;
  projectRef: ProjectRef;
  target?: string | null;
}>) {
  const t = useTranslations("shared.domainContext");
  const sharedErrors = useSharedErrorMessages();
  const { readOnly } = useProjectWriteMode();
  const router = useRouter();
  const host = normalizeHost(target);
  const normalizedTarget = target ? normalizeDomain(target) : null;
  const normalizedOwn = projectDomain ? normalizeDomain(projectDomain) : null;
  const [locallyTracked, setLocallyTracked] = useState<string | null>(null);
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);

  const isKnownCompetitor = Boolean(
    normalizedTarget &&
      (locallyTracked === normalizedTarget ||
        competitorDomains.some((domain) => normalizeDomain(domain) === normalizedTarget)),
  );
  const isDifferentExternalTarget = Boolean(
    normalizedTarget && normalizedOwn && normalizedTarget !== normalizedOwn,
  );
  const canOfferTrackAction = Boolean(
    normalizedTarget &&
      active !== "competitors" &&
      !isKnownCompetitor &&
      normalizedTarget !== normalizedOwn &&
      canTrackCompetitor &&
      !readOnly &&
      addCompetitorAction,
  );

  const competitorsHref =
    normalizedTarget && isKnownCompetitor
      ? `${appPath(projectRef, "competitors")}?tab=gap&view=&rival=${encodeURIComponent(normalizedTarget)}`
      : isDifferentExternalTarget
        ? `${appPath(projectRef, "competitors")}?tab=discover`
        : appPath(projectRef, "competitors");

  function hasCapacityCode(error: unknown) {
    if (!error || typeof error !== "object" || !("code" in error)) return false;
    return (
      error.code === "plan_limit_reached" ||
      error.code === "subscription_required" ||
      error.code === "activation_required"
    );
  }

  async function handleTrackCompetitor() {
    if (!normalizedTarget || !addCompetitorAction || tracking) return;
    setTracking(true);
    setTrackError(null);
    try {
      await capacityActionClient(addCompetitorAction as never)({
        domain: normalizedTarget,
        projectId: projectRef,
      });
      setLocallyTracked(normalizedTarget);
      router.refresh();
    } catch (error) {
      if (!hasCapacityCode(error)) {
        setTrackError(presentSafeActionError(error, sharedErrors, t("trackError")));
        router.refresh();
      }
    } finally {
      setTracking(false);
    }
  }

  const items: {
    href: string;
    icon: typeof Globe;
    id: DomainContextModule;
    label: string;
  }[] = [
    {
      href: host
        ? `${appPath(projectRef, "domain-overview")}?domain=${encodeURIComponent(host)}`
        : appPath(projectRef, "domain-overview"),
      icon: Globe,
      id: "domain-overview",
      label: t("domainOverview"),
    },
    {
      href: host
        ? `${appPath(projectRef, "backlinks")}?target=${encodeURIComponent(host)}&scope=site`
        : appPath(projectRef, "backlinks"),
      icon: LinkIcon,
      id: "backlinks",
      label: t("backlinks"),
    },
    {
      href: competitorsHref,
      icon: UsersThree,
      id: "competitors",
      label: t("competitors"),
    },
  ];

  return (
    <nav
      aria-label={t("aria")}
      className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-bg-elev px-3 py-1.5"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {host ? (
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-fg-muted">
            <Globe aria-hidden className="shrink-0" size={13} weight="regular" />
            <span className="truncate text-fg">{host}</span>
          </span>
        ) : (
          <span className="text-[12px] font-medium text-fg-muted">{t("aria")}</span>
        )}
        {active !== "competitors" && isKnownCompetitor ? (
          <PillBadge>{t("tracked")}</PillBadge>
        ) : null}
        {canOfferTrackAction ? (
          <Button
            disabled={tracking}
            loading={tracking}
            onClick={() => void handleTrackCompetitor()}
            size="xs"
            type="button"
            variant="secondary"
          >
            {tracking ? t("tracking") : t("trackCompetitor")}
          </Button>
        ) : null}
        {trackError ? (
          <span className="text-[11.5px] font-medium text-red-text" role="alert">
            {trackError}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isCurrent = item.id === active;
          return (
            <Link
              aria-current={isCurrent ? "page" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-control px-2.5 py-1 text-[12px] font-medium transition-colors",
                isCurrent
                  ? "bg-bg-subtle text-fg shadow-xs"
                  : "text-fg-muted hover:bg-bg-subtle/60 hover:text-fg",
              )}
              href={item.href}
              key={item.id}
            >
              <Icon aria-hidden size={13} weight="regular" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
