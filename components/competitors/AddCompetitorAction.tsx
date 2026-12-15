"use client";

import { AddCompetitorDrawer } from "@/components/competitors/AddCompetitorDrawer";
import { OrganicCompetitorDiscoveryCard } from "@/components/competitors/OrganicCompetitorDiscoveryCard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ModuleMark } from "@/components/ui/ModuleMark";
import type { DiscoverOrganicCompetitorsAction } from "@/lib/actions/competitors";
import { capacityActionClient } from "@/lib/capacity/action";
import type { SuggestedCompetitor } from "@/lib/competitors/types";
import type { OrganicCompetitorRow } from "@/lib/providers/types";
import type { ProjectRef } from "@/lib/routing/app-path";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { UsersThreeIcon as UsersThree } from "@phosphor-icons/react/dist/csr/UsersThree";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

type AddCompetitorActionProps = {
  canCreate: boolean;
  projectDomain?: string;
  projectId: string;
  projectRef?: ProjectRef;
  suggestions?: SuggestedCompetitor[];
};

export function AddCompetitorAction({
  canCreate,
  projectDomain,
  projectId,
  projectRef,
  suggestions = [],
}: Readonly<AddCompetitorActionProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const [open, setOpen] = useState(false);

  if (!canCreate) return null;

  return (
    <>
      <Button
        className="shrink-0"
        onClick={() => setOpen(true)}
        size="sm"
        startIcon={<Plus aria-hidden size={14} weight="regular" />}
        type="button"
      >
        {t("addCompetitor")}
      </Button>
      <AddCompetitorDrawer
        canCreate={canCreate}
        onClose={() => setOpen(false)}
        open={open}
        projectDomain={projectDomain}
        projectId={projectId}
        projectRef={projectRef}
        suggestions={suggestions}
      />
    </>
  );
}

export function NoCompetitorsEmptyState({
  addCompetitorAction,
  canCreate,
  discoverCompetitorsAction,
  initialDiscoveredRows,
  locationId,
  projectDomain,
  projectId,
  projectRef,
  suggestions,
  targetKeywordsCount,
}: Readonly<{
  addCompetitorAction?: (input: unknown) => Promise<unknown>;
  canCreate: boolean;
  discoverCompetitorsAction?: DiscoverOrganicCompetitorsAction;
  initialDiscoveredRows?: OrganicCompetitorRow[] | null;
  locationId?: string;
  projectDomain?: string;
  projectId: string;
  projectRef?: ProjectRef;
  suggestions: readonly SuggestedCompetitor[];
  targetKeywordsCount?: number;
}>) {
  const t = useTranslations("projectCompetitors.workspace");
  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <EmptyState
        action={
          canCreate ? (
            <AddCompetitorAction
              canCreate
              projectDomain={projectDomain}
              projectId={projectId}
              suggestions={[...suggestions]}
            />
          ) : undefined
        }
        description={t("noCompetitorsDescription")}
        mark={<ModuleMark bordered icon={UsersThree} />}
        title={t("noCompetitorsTitle")}
      />
      {canCreate ? (
        <SuggestedCompetitorsCard
          addCompetitorAction={addCompetitorAction}
          projectId={projectId}
          suggestions={suggestions}
        />
      ) : null}
      <OrganicCompetitorDiscoveryCard
        addCompetitorAction={addCompetitorAction}
        canCreate={canCreate}
        discoverAction={discoverCompetitorsAction}
        initialRows={initialDiscoveredRows}
        locationId={locationId}
        projectDomain={projectDomain}
        projectId={projectId}
        projectRef={projectRef}
        targetKeywordsCount={targetKeywordsCount}
        trackedDomains={[]}
      />
    </div>
  );
}

export function SuggestedCompetitorsCard({
  addCompetitorAction,
  projectId,
  suggestions,
}: Readonly<{
  addCompetitorAction?: (input: unknown) => Promise<unknown>;
  projectId: string;
  suggestions: readonly SuggestedCompetitor[];
}>) {
  const t = useTranslations("projectCompetitors.workspace");
  const router = useRouter();
  const [addingDomain, setAddingDomain] = useState<string | null>(null);
  const [suggestionError, setSuggestionError] = useState(false);
  const inlineSuggestions = suggestions.slice(0, 5);

  if (inlineSuggestions.length === 0) return null;

  async function addSuggested(domain: string) {
    if (!addCompetitorAction || addingDomain) return;
    setAddingDomain(domain);
    setSuggestionError(false);
    try {
      const invoke = capacityActionClient(addCompetitorAction as never);
      await invoke({
        domain,
        projectId,
      });
      router.refresh();
    } catch {
      setSuggestionError(true);
    } finally {
      setAddingDomain(null);
    }
  }

  return (
    <section
      aria-label={t("suggestedFromSerpTitle")}
      className="grid gap-3 rounded-card border border-border bg-bg-elev p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-[13.5px] font-semibold text-fg">{t("suggestedFromSerpTitle")}</h3>
        {suggestionError ? (
          <span className="text-[12px] text-red-text" role="status">
            {t("suggestedAddError")}
          </span>
        ) : null}
      </div>
      <ul className="m-0 grid list-none divide-y divide-border p-0">
        {inlineSuggestions.map((item) => (
          <li
            className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
            key={item.domain}
          >
            <div className="min-w-0">
              <div className="truncate text-[13px] font-medium text-fg">{item.domain}</div>
              <div className="text-[11.5px] text-fg-muted">
                {t("suggestedSharedKeywords", { count: item.overlap })}
              </div>
            </div>
            {addCompetitorAction ? (
              <Button
                disabled={Boolean(addingDomain)}
                loading={addingDomain === item.domain}
                onClick={() => void addSuggested(item.domain)}
                size="xs"
                type="button"
                variant="outline"
              >
                {t("suggestedAddAction")}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
