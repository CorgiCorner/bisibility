"use client";

import { Badge, displayTime, Metric, Panel } from "@/components/admin/AdminPrimitives";
import { AdminSectionUnavailable } from "@/components/admin/AdminSectionUnavailable";
import { useDateDisplay } from "@/components/dates/DateFormatProvider";
import { ReadOnlyDataTable } from "@/components/ui/data-table/ReadOnlyDataTable";
import type { AdminAlertEvaluations } from "@/lib/queries/admin/alert-evaluation-data";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

type EvaluationTranslations = ReturnType<typeof useTranslations<"instanceAdmin.alertEvaluation">>;

function OutcomeWindow({
  data,
  recent,
}: Readonly<{ data: AdminAlertEvaluations; recent: boolean }>) {
  const t = useTranslations("instanceAdmin");
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">
        {t(recent ? "dashboard.rankChecks.last24Hours" : "dashboard.rankChecks.last7Days")}
      </h3>
      <div className="overflow-hidden rounded-control border border-border">
        <div className="-mb-px -mr-px grid grid-cols-2 sm:grid-cols-4">
          {data.outcomes.map((row) => (
            <Metric
              key={row.outcome}
              label={t(`alertEvaluation.outcomes.${row.outcome}`)}
              value={recent ? row.dayCount : row.weekCount}
              variant="cell"
            />
          ))}
          <Metric
            label={t("alertEvaluation.capHits")}
            value={recent ? data.capDay : data.capWeek}
            variant="cell"
          />
        </div>
      </div>
    </div>
  );
}

function EvidenceWeight({ data }: Readonly<{ data: AdminAlertEvaluations }>) {
  const t = useTranslations("instanceAdmin");
  const unavailable = t("values.unavailable");
  const bytes = (value: number | null) =>
    value === null ? unavailable : t("alertEvaluation.bytes", { value });
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">
        {t("alertEvaluation.evidence")}
      </h3>
      <div className="overflow-hidden rounded-control border border-border">
        <div className="-mb-px -mr-px grid grid-cols-2 sm:grid-cols-4">
          <Metric
            label={t("alertEvaluation.aiMax")}
            value={bytes(data.aiWeight.maxBytes)}
            variant="cell"
          />
          <Metric
            label={t("alertEvaluation.aiP95")}
            value={bytes(data.aiWeight.p95Bytes)}
            variant="cell"
          />
          <Metric
            label={t("alertEvaluation.keywordMax")}
            value={bytes(data.keywordWeight.maxBytes)}
            variant="cell"
          />
          <Metric
            label={t("alertEvaluation.keywordP95")}
            value={bytes(data.keywordWeight.p95Bytes)}
            variant="cell"
          />
        </div>
      </div>
      <p className="mb-0 mt-2 text-xs text-fg-muted [overflow-wrap:anywhere]">
        {t("alertEvaluation.largest", {
          rule: data.aiWeight.largestRule ?? unavailable,
          size: bytes(data.aiWeight.maxBytes),
        })}
      </p>
    </div>
  );
}

type DetailRow = { id: string; cells: ReactNode[] };

function EvaluationDetailTable({
  title,
  id,
  labels,
  rows,
  empty,
}: Readonly<{
  title: string;
  id: string;
  labels: readonly { label: string; size: number }[];
  rows: DetailRow[];
  empty: string;
}>) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">{title}</h3>
      <ReadOnlyDataTable
        emptyState={<p className="px-3 py-2 text-xs text-fg-muted">{empty}</p>}
        fillLastColumn
        headers={labels}
        id={id}
        label={title}
        rows={rows}
      />
    </div>
  );
}

function IssueDetail({
  entry,
  t,
}: Readonly<{ entry: AdminAlertEvaluations["issues"][number]; t: EvaluationTranslations }>) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs [overflow-wrap:anywhere]">
      {entry.outcome === "fired" ? (
        <Badge status="warning">{t("capHits")}</Badge>
      ) : (
        <Badge status={entry.outcome === "failed" ? "failed" : "warning"}>
          {t(`outcomes.${entry.outcome}`)}
        </Badge>
      )}
      {entry.outcome === "fired" ? (
        <span>
          {t("capDetail", { matching: entry.matchingItemCount, stored: entry.storedItemCount })}
        </span>
      ) : entry.errorCode ? (
        <code>{entry.errorCode}</code>
      ) : null}
    </div>
  );
}

function EvaluationDetails({ data }: Readonly<{ data: AdminAlertEvaluations }>) {
  const t = useTranslations("instanceAdmin.alertEvaluation");
  const values = useTranslations("instanceAdmin.values");
  const admin = useTranslations("instanceAdmin");
  const context = useDateDisplay();
  const unavailable = values("unavailable");
  return (
    <>
      <EvaluationDetailTable
        empty={t("noIssues")}
        id="admin-alert-evaluation-issues"
        labels={[
          { label: admin("metering.project"), size: 180 },
          { label: t("rule"), size: 240 },
          { label: admin("audit.time"), size: 180 },
          { label: t("result"), size: 220 },
        ]}
        rows={data.issues.map((row) => ({
          id: row.id,
          cells: [
            <strong className="text-xs" key="project">
              {row.projectLabel}
            </strong>,
            <code className="text-xs [overflow-wrap:anywhere]" key="rule">
              {row.rulePublicId}
            </code>,
            <span className="text-xs text-fg-muted" key="time">
              {displayTime(row.finishedAt, context, unavailable)}
            </span>,
            <IssueDetail entry={row} key="result" t={t} />,
          ],
        }))}
        title={t("issues")}
      />
      <EvaluationDetailTable
        empty={t("noProperties")}
        id="admin-alert-evaluation-properties"
        labels={[
          { label: admin("metering.project"), size: 180 },
          { label: t("property"), size: 420 },
          { label: t("lastSuccess"), size: 220 },
        ]}
        rows={data.properties.map((row) => ({
          id: row.id,
          cells: [
            <strong className="text-xs" key="project">
              {row.projectLabel}
            </strong>,
            <span className="text-xs [overflow-wrap:anywhere]" key="property">
              {row.propertyKey}
            </span>,
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" key="last-success">
              <span>
                {row.lastSuccess ? displayTime(row.lastSuccess, context, unavailable) : t("never")}
              </span>
              {row.stale && <Badge status="warning">{t("stale")}</Badge>}
            </div>,
          ],
        }))}
        title={t("freshness")}
      />
    </>
  );
}

export function AdminAlertEvaluationsPanel({
  data,
  available,
}: Readonly<{ data: AdminAlertEvaluations | null; available: boolean }>) {
  const t = useTranslations("instanceAdmin.alertEvaluation");
  return (
    <Panel description={t("description")} id="admin-alert-evaluations" title={t("title")}>
      {data && available ? (
        <div className="space-y-5">
          <OutcomeWindow data={data} recent />
          <OutcomeWindow data={data} recent={false} />
          <EvidenceWeight data={data} />
          <EvaluationDetails data={data} />
        </div>
      ) : (
        <AdminSectionUnavailable>{t("unavailable")}</AdminSectionUnavailable>
      )}
    </Panel>
  );
}
