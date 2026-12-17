"use client";

import { CompetitorDomainLink } from "@/components/competitors/CompetitorDomainLink";
import type { DataTableSizeInput } from "@/components/ui/data-table/data-table-sizing";
import type { DataTableColumn } from "@/components/ui/data-table/data-table-types";
import { RowActionsMenu } from "@/components/ui/RowActionsMenu";
import { TagChip } from "@/components/ui/TagChip";
import { Tooltip } from "@/components/ui/Tooltip";
import type { DateDisplayContext } from "@/lib/dates/format";
import { formatDisplayDate } from "@/lib/dates/format";
import type { CompetitorSetSettingsModel } from "@/lib/queries/competitor-set-settings";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import type { useTranslations } from "next-intl";
import { OverrideCell, type ReplaceMarketsAction } from "./OverrideCell";

export type CompetitorSetRow = CompetitorSetSettingsModel["competitors"][number] & { id: string };

export const COMPETITOR_SET_BASE_COLUMN_SPECS = [
  { flex: 1, id: "domain", minSize: 192, size: 192 },
  { flex: 1.3, id: "aliases", minSize: 216, size: 216 },
  { flex: 1.2, id: "markets", minSize: 208, size: 240 },
  { id: "source", minSize: 112, size: 128 },
  { id: "added", minSize: 112, size: 112 },
] as const satisfies readonly DataTableSizeInput[];

type CompetitorSetColumnSpec = DataTableSizeInput & {
  align?: "start" | "end";
  hideHeader?: boolean;
  pin?: "left" | "right";
};

export const COMPETITOR_SET_ACTIONS_COLUMN_SPEC = {
  align: "end",
  hideHeader: true,
  id: "actions",
  maxSize: 60,
  minSize: 60,
  pin: "right",
  size: 60,
} as const satisfies CompetitorSetColumnSpec;

export const COMPETITOR_SET_WORKSPACE_COLUMN_SPECS = [
  ...COMPETITOR_SET_BASE_COLUMN_SPECS,
  COMPETITOR_SET_ACTIONS_COLUMN_SPEC,
] as const satisfies readonly CompetitorSetColumnSpec[];

type CompetitorSetTranslations = ReturnType<typeof useTranslations<"projectCompetitors.ui">>;

function suggestionEvidence(evidence: unknown, t: CompetitorSetTranslations) {
  if (!evidence || typeof evidence !== "object") return t("suggestedEvidence");
  const value = evidence as Record<string, unknown>;
  if (
    typeof value.seenOn === "number" &&
    typeof value.of === "number" &&
    typeof value.bestPosition === "number"
  ) {
    return t("suggestedEvidenceDetail", {
      bestPosition: value.bestPosition,
      of: value.of,
      seenOn: value.seenOn,
    });
  }
  return t("suggestedEvidence");
}

function addedDate(createdAt: Date, dateDisplay: DateDisplayContext) {
  return formatDisplayDate(createdAt.toISOString().slice(0, 10), dateDisplay);
}

export function competitorSetColumns({
  canCreateAlert = false,
  canEdit,
  canDelete,
  markets,
  onNavigate,
  projectId,
  projectRef,
  replaceMarkets,
  onEdit,
  onRemove,
  dateDisplay,
  t,
}: {
  canCreateAlert?: boolean;
  canEdit: boolean;
  canDelete: boolean;
  markets: CompetitorSetSettingsModel["markets"];
  onNavigate?: (href: string) => void;
  projectId: string;
  projectRef?: ProjectRef;
  replaceMarkets?: ReplaceMarketsAction;
  onEdit: (competitor: CompetitorSetRow) => void;
  onRemove: (competitor: CompetitorSetRow) => void;
  dateDisplay: DateDisplayContext;
  t: CompetitorSetTranslations;
}): readonly DataTableColumn<CompetitorSetRow>[] {
  const columns: DataTableColumn<CompetitorSetRow>[] = [
    {
      accessorKey: "domain",
      cell: ({ row }) => <CompetitorDomainLink domain={row.original.domain} />,
      header: t("domain"),
      id: "domain",
      meta: { flex: 1, lockResize: true, lockVisible: true, sortable: false, title: t("domain") },
      minSize: 192,
      size: 192,
    },
    {
      accessorKey: "aliases",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          {row.original.aliases.length ? (
            row.original.aliases.map((alias) => <TagChip key={alias} label={alias} />)
          ) : (
            <span className="text-fg-muted">-</span>
          )}
        </div>
      ),
      header: t("brandAliases"),
      id: "aliases",
      meta: {
        flex: 1.3,
        lockResize: true,
        lockVisible: true,
        sortable: false,
        title: t("brandAliases"),
      },
      minSize: 216,
      size: 216,
    },
    {
      accessorKey: "scopePolicy",
      cell: ({ row }) => (
        <OverrideCell
          availableMarkets={markets}
          canEdit={Boolean(canEdit && replaceMarkets)}
          competitorId={row.original.publicId}
          overrides={row.original.overrides}
          projectId={projectId}
          replaceMarkets={replaceMarkets}
          scopePolicy={row.original.scopePolicy}
        />
      ),
      header: t("inMarkets"),
      id: "markets",
      meta: {
        flex: 1.2,
        lockResize: true,
        lockVisible: true,
        sortable: false,
        title: t("inMarkets"),
      },
      minSize: 208,
      size: 240,
    },
    {
      accessorKey: "source",
      cell: ({ row }) => (
        <span className="text-[11px] text-fg-muted">
          <span>{row.original.source}</span>
          {row.original.source === "suggested" && row.original.evidence ? (
            <Tooltip content={suggestionEvidence(row.original.evidence, t)} semantics="description">
              <button className="mt-1 block text-[10px] text-fg-muted underline" type="button">
                {t("why")}
              </button>
            </Tooltip>
          ) : null}
        </span>
      ),
      header: t("source"),
      id: "source",
      meta: { lockResize: true, lockVisible: true, sortable: false, title: t("source") },
      minSize: 112,
      size: 128,
    },
    {
      accessorKey: "createdAt",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-[11px] text-fg-muted">
          {addedDate(row.original.createdAt, dateDisplay)}
        </span>
      ),
      header: t("added"),
      id: "added",
      meta: { lockResize: true, lockVisible: true, sortable: false, title: t("added") },
      minSize: 112,
      size: 112,
    },
  ];
  if (canEdit || canDelete || (projectRef && onNavigate))
    columns.push({
      id: "actions",
      header: "",
      size: 60,
      minSize: 60,
      maxSize: 60,
      meta: {
        align: "end",
        lockResize: true,
        lockVisible: true,
        pin: "right",
        sortable: false,
        title: t("actions"),
      },
      cell: ({ row }) => {
        const domain = row.original.domain;
        const navItems =
          projectRef && onNavigate
            ? [
                {
                  label: t("jumpCompareRankTracker"),
                  onSelect: () =>
                    onNavigate(
                      `${appPath(projectRef, "rank-tracker")}?compare=${encodeURIComponent(row.original.publicId)}`,
                    ),
                },
                {
                  label: t("jumpKeywordGap"),
                  onSelect: () =>
                    onNavigate(
                      `${appPath(projectRef, "competitors")}?tab=gap&view=&rival=${encodeURIComponent(domain)}`,
                    ),
                },
                {
                  label: t("jumpDomainOverview"),
                  onSelect: () =>
                    onNavigate(
                      `${appPath(projectRef, "domain-overview")}?domain=${encodeURIComponent(domain)}`,
                    ),
                },
                {
                  label: t("jumpBacklinks"),
                  onSelect: () =>
                    onNavigate(
                      `${appPath(projectRef, "backlinks")}?target=${encodeURIComponent(domain)}&scope=site`,
                    ),
                },
                {
                  label: t("jumpAiVisibility"),
                  onSelect: () => onNavigate(appPath(projectRef, "ai-visibility")),
                },
                ...(canCreateAlert
                  ? [
                      {
                        label: t("jumpSetAlert"),
                        onSelect: () =>
                          onNavigate(
                            `${appPath(projectRef, "alerts")}?newRule=competitor_overtake&competitor=${encodeURIComponent(domain)}`,
                          ),
                      },
                    ]
                  : []),
              ]
            : [];
        return (
          <RowActionsMenu
            ariaLabel={t("actionsFor", { domain })}
            items={[
              ...navItems,
              ...(canEdit ? [{ label: t("edit"), onSelect: () => onEdit(row.original) }] : []),
              ...(canDelete
                ? [{ label: t("remove"), danger: true, onSelect: () => onRemove(row.original) }]
                : []),
            ]}
          />
        );
      },
    });
  return columns;
}
