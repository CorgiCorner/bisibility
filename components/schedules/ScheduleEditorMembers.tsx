"use client";

import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/data-table/DataTable";
import { cn } from "@/lib/ui/cn";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useTranslations } from "next-intl";
import { moveSummary, type ScheduleEditorMember } from "./ScheduleEditorModel";
import { scheduleMemberTableColumns } from "./schedule-members-table-columns";

type ScheduleEditorMembersProps = {
  canEdit?: boolean;
  compact?: boolean;
  memberCount: number;
  memberSummary?: string;
  onOpenDrawer: () => void;
  onRemove?: (member: ScheduleEditorMember) => void;
  removalError?: string | null;
  removingId?: string | null;
  pendingMembers: readonly ScheduleEditorMember[];
  scheduleName: string;
  storedMembers: readonly ScheduleEditorMember[];
};

export function ScheduleEditorMembers({
  canEdit = true,
  compact = false,
  memberCount,
  memberSummary,
  onOpenDrawer,
  onRemove,
  removalError,
  removingId,
  pendingMembers,
  scheduleName,
  storedMembers,
}: Readonly<ScheduleEditorMembersProps>) {
  const t = useTranslations("projectRuns.schedules");
  const members = [...storedMembers, ...pendingMembers];
  const rows = members.map((member) => ({ ...member, id: member.publicId }));
  const consequence = moveSummary(pendingMembers, scheduleName, {
    combine: (scheduled, manual) => t("editor.moveCombined", { manual, scheduled }),
    manual: (count) => t("editor.moveManual", { count }),
    scheduled: (count) => t("editor.moveScheduled", { count }),
    summary: (summary, name) => t("editor.moveSummary", { name, summary }),
  });

  return (
    <section className="min-w-0 overflow-hidden rounded-card border border-border bg-bg-elev">
      <header
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 px-4 py-3.5",
          compact && "max-sm:py-2 max-sm:pl-3",
          members.length === 0 && "border-b border-border",
        )}
      >
        {compact ? (
          <h2 className="m-0 min-w-0 text-sm font-semibold">
            {t("editor.memberCount", { count: memberCount })}
          </h2>
        ) : (
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold text-fg">{t("editor.members")}</span>
            <span className="mt-0.5 block text-[12.5px] leading-5 text-fg-muted">
              {memberSummary ?? t("editor.memberCount", { count: memberCount })}
            </span>
          </span>
        )}
        {canEdit ? (
          <Button
            onClick={onOpenDrawer}
            aria-label={t("addKeywords")}
            size="input"
            type="button"
            variant={compact ? "ghost" : "secondary"}
            className={cn(compact && "max-sm:size-11 max-sm:min-w-11 max-sm:p-0")}
          >
            {compact ? (
              <span className="inline-grid place-items-center max-sm:size-8 max-sm:rounded-control max-sm:bg-[var(--button-secondary-bg)]">
                <PlusIcon aria-hidden weight="regular" size={16} />
              </span>
            ) : null}
            <span className={cn(compact && "max-sm:sr-only")}>{t("addKeywords")}</span>
          </Button>
        ) : null}
      </header>

      {members.length ? (
        <div className="min-w-0">
          <DataTable
            bordered={false}
            ariaLabel={t("editor.membersTable")}
            columns={scheduleMemberTableColumns(
              t,
              pendingMembers.length > 0,
              canEdit ? onRemove : undefined,
              removingId,
              compact,
            )}
            id={compact ? "schedule-editor-draft-members" : "schedule-editor-members"}
            layout="auto"
            onSortingChange={() => undefined}
            rowClassName={() => (compact ? "h-auto! min-h-17 [&>[role=cell]]:py-2.5" : "")}
            rows={rows}
            sorting={null}
          />
        </div>
      ) : (
        <p className="m-0 px-4 py-4 text-[12px] leading-5 text-fg-muted">
          {t("editor.memberEmpty")}
        </p>
      )}
      {removalError ? (
        <p role="alert" className="m-0 border-t border-border px-4 py-3 text-[12px] text-fg-muted">
          {removalError}
        </p>
      ) : null}
      {consequence ? (
        <p className="m-0 border-t border-border px-4 py-3 text-[11.5px] leading-5 text-fg-muted">
          {consequence}
        </p>
      ) : null}
      {!compact && members.length ? (
        <div className="border-t border-border px-4 py-3 text-[11px] tabular-nums text-fg-muted">
          {t("editor.memberRange", { shown: members.length, total: memberCount })}
        </div>
      ) : null}
    </section>
  );
}
