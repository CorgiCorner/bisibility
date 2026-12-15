"use client";

import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import type { CompetitorDiscoveryEvidenceItem } from "@/lib/competitors/types";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CompetitorTile } from "./CompetitorTile";

type SerpDetectedRowProps = {
  bulkBusy: boolean;
  busyDomain: string | null;
  canCreate: boolean;
  canUpdate: boolean;
  checked: boolean;
  hasConfirm: boolean;
  hasDismiss: boolean;
  item: CompetitorDiscoveryEvidenceItem;
  onDismiss: (domain: string) => void;
  onToggleSelect: (domain: string, checked: boolean) => void;
  onTrack: (domain: string) => void;
  projectRef: ProjectRef;
};

export function SerpDetectedRow({
  bulkBusy,
  busyDomain,
  canCreate,
  canUpdate,
  checked,
  hasConfirm,
  hasDismiss,
  item,
  onDismiss,
  onToggleSelect,
  onTrack,
  projectRef,
}: Readonly<SerpDetectedRowProps>) {
  const t = useTranslations("projectCompetitors.discovery");
  const uiT = useTranslations("projectCompetitors.ui");

  const pct = item.of > 0 ? Math.max(4, Math.round((item.seenOn / item.of) * 100)) : 0;
  const categoryLabel =
    item.kind === "competitor"
      ? t("categoryCompetitor")
      : item.kind === "platform"
        ? t("categoryPlatform")
        : t("categoryOther");

  return (
    <tr className={cn("border-b border-border/70 last:border-b-0", checked && "bg-bg-subtle")}>
      {canCreate && hasConfirm ? (
        <td className="px-3 py-2">
          <Checkbox
            aria-label={item.domain}
            checked={checked}
            disabled={bulkBusy}
            onChange={(event) => onToggleSelect(item.domain, event.currentTarget.checked)}
          />
        </td>
      ) : null}
      <td className="px-3 py-2">
        <div className="flex items-center gap-2.5">
          <CompetitorTile domain={item.domain} initials={item.domain.slice(0, 2).toUpperCase()} />
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              className="inline-flex items-center gap-1 font-medium text-fg hover:text-accent-text hover:underline"
              href={`${appPath(projectRef, "domain-overview")}?domain=${encodeURIComponent(item.domain)}`}
            >
              <span>{item.domain}</span>
              <ArrowUpRight aria-hidden className="opacity-70" size={11} weight="regular" />
            </Link>
            <Link
              aria-label={`${t("columns.backlinks")}: ${item.domain}`}
              className="text-fg-muted hover:text-accent-text"
              href={`${appPath(projectRef, "backlinks")}?target=${encodeURIComponent(item.domain)}&scope=site`}
              title={t("columns.backlinks")}
            >
              <LinkIcon aria-hidden size={12} weight="regular" />
            </Link>
          </div>
        </div>
      </td>
      <td className="px-3 py-2 font-mono text-xs tabular-nums">
        <div className="flex items-center gap-2">
          <span className="inline-block h-1.5 w-14 overflow-hidden rounded-full bg-bg-sunken">
            <span
              className="block h-full rounded-full bg-accent-solid"
              style={{ width: `${pct}%` }}
            />
          </span>
          <span className="text-fg">{t("seenOf", { seen: item.seenOn, total: item.of })}</span>
          <span className="text-fg-muted">
            ({t("nonBrandOverlap", { count: item.nonBrandSeenOn })})
          </span>
        </div>
      </td>
      <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-fg">
        {uiT("rank", { rank: item.bestPosition })}
      </td>
      <td className="px-3 py-2">
        <span className="inline-flex rounded-full bg-bg-sunken px-2 py-0.5 text-[11px] font-medium text-fg-muted">
          {categoryLabel}
        </span>
      </td>
      <td className="px-3 py-2 text-right">
        <div className="inline-flex items-center gap-1.5">
          {canUpdate && hasDismiss ? (
            <Button
              disabled={Boolean(busyDomain) || bulkBusy}
              onClick={() => onDismiss(item.domain)}
              size="xs"
              type="button"
              variant="ghost"
            >
              {t("dismiss")}
            </Button>
          ) : null}
          {canCreate && hasConfirm ? (
            <Button
              disabled={Boolean(busyDomain) || bulkBusy}
              loading={busyDomain === item.domain}
              onClick={() => onTrack(item.domain)}
              size="xs"
              type="button"
              variant="outline"
            >
              {t("addButton")}
            </Button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}
