"use client";

import { useSectionDisclosure } from "@/components/keyword-detail-history/section-disclosure";
import { Card } from "@/components/ui/Card";
import type { ProviderActionHandlers } from "@/lib/integrations/types";
import type { KeywordDetailTrafficState } from "@/lib/keyword-detail/state-model";
import type { KeywordTrafficDetail, PageTrafficSnapshotLike } from "@/lib/queries/keyword-traffic";
import { appPath } from "@/lib/routing/app-path";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { AnalyticsProviderBadge } from "./AnalyticsProviderBadge";
import { KeywordTrafficEmptyPanel } from "./KeywordTrafficEmptyPanel";
import { KeywordTrafficHeader } from "./KeywordTrafficHeader";
import { KeywordTrafficSync } from "./KeywordTrafficSync";

type QueryTraffic = NonNullable<KeywordTrafficDetail["query"]>;
type Stat = { label: string; value: string | null };
const sectionBodyClassName = "-mx-5 mt-4 border-t border-border px-5";

type KeywordTrafficCardProps = {
  canSync?: boolean;
  projectRef: string;
  syncTrafficAction?: ProviderActionHandlers["syncProjectTraffic"];
  traffic: KeywordTrafficDetail;
  trafficState?: KeywordDetailTrafficState;
};

function formatCount(value: number, format: ReturnType<typeof useFormatter>) {
  return format.number(value, { maximumFractionDigits: 0 });
}

function formatRate(value: number, format: ReturnType<typeof useFormatter>) {
  const percent = value > 1 ? value : value * 100;
  return format.number(percent / 100, { maximumFractionDigits: 1, style: "percent" });
}

function formatDuration(
  seconds: number,
  t: ReturnType<typeof useTranslations<"projectRankTracker.keywordDetail.traffic">>,
) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const remainder = Math.round(Math.max(0, seconds) % 60);
  return minutes
    ? t("minutesSeconds", { minutes, seconds: remainder })
    : t("seconds", { seconds: remainder });
}

function StatGrid({
  stats,
  t,
}: Readonly<{
  stats: Stat[];
  t: ReturnType<typeof useTranslations<"projectRankTracker.keywordDetail.traffic">>;
}>) {
  return (
    <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2.5">
      {stats.map((stat) => (
        <div
          className="rounded-control border border-border bg-bg-sunken px-3 py-2.5"
          key={stat.label}
        >
          <p className="m-0 font-sans tabular-nums text-[10px] uppercase tracking-[0.65px] text-fg-muted">
            {stat.label}
          </p>
          <p className="m-0 mt-1 text-[18px] font-semibold leading-none text-fg">
            {stat.value ?? t("noData")}
          </p>
        </div>
      ))}
    </div>
  );
}

function SearchPerformanceCard({
  query,
  connected,
}: Readonly<{ query: QueryTraffic; connected: boolean }>) {
  const { open, toggle } = useSectionDisclosure("search-performance");
  const t = useTranslations("projectRankTracker.keywordDetail.traffic");
  const format = useFormatter();
  const stats: Stat[] = [
    { label: t("clicks"), value: formatCount(query.clicks, format) },
    { label: t("impressions"), value: formatCount(query.impressions, format) },
    { label: t("ctr"), value: formatRate(query.ctr, format) },
    {
      label: t("averagePosition"),
      value: format.number(query.position, { maximumFractionDigits: 1 }),
    },
  ];

  return (
    <Card className="rounded-card" size="lg">
      <KeywordTrafficHeader
        title={t("searchPerformance")}
        help={t("searchPerformanceHelp", { days: query.windowDays })}
        description={t("dataThrough", {
          date: format.dateTime(query.date, { dateStyle: "medium", timeZone: "UTC" }),
        })}
        open={open}
        toggle={toggle}
      />
      <div className={sectionBodyClassName} hidden={!open}>
        <div className="mt-3">
          <AnalyticsProviderBadge provider={query.provider} connected={connected} />
        </div>
        <StatGrid stats={stats} t={t} />
        <p className="m-0 mt-3 text-[11.5px] leading-[1.45] text-fg-muted">
          {t("gscPositionNote")}
        </p>
      </div>
    </Card>
  );
}

function SearchPerformanceEmpty({
  connected,
  projectRef,
}: Readonly<{ connected: boolean; projectRef: string }>) {
  const { open, toggle } = useSectionDisclosure("search-performance");
  const t = useTranslations("projectRankTracker.keywordDetail.traffic");
  return (
    <Card className="rounded-card" size="lg">
      <KeywordTrafficHeader
        title={t("searchPerformance")}
        help={t("searchPerformanceHelp", { days: 28 })}
        open={open}
        toggle={toggle}
      />
      <div className={sectionBodyClassName} hidden={!open}>
        <div className="mt-3">
          <AnalyticsProviderBadge provider="gsc" connected={connected} />
        </div>
        <KeywordTrafficEmptyPanel>
          {connected ? (
            <p className="m-0 text-[13.5px] font-medium text-fg">{t("awaitingSync")}</p>
          ) : (
            <>
              <p className="m-0 text-[13.5px] text-fg-muted">{t("connectDescription")}</p>
              <Link
                className="mt-3 inline-flex text-[13px] font-semibold text-fg underline decoration-fg underline-offset-3"
                href={appPath(projectRef, "providers")}
              >
                {t("connect")}
              </Link>
            </>
          )}
        </KeywordTrafficEmptyPanel>
      </div>
    </Card>
  );
}

function optionalPageStats(
  page: PageTrafficSnapshotLike,
  format: ReturnType<typeof useFormatter>,
  t: ReturnType<typeof useTranslations<"projectRankTracker.keywordDetail.traffic">>,
): Stat[] {
  const stats: (Stat | null)[] = [
    page.visitors === null
      ? null
      : { label: t("visitors"), value: formatCount(page.visitors, format) },
    {
      label: page.provider === "plausible" ? t("pageviews") : t("sessions"),
      value: formatCount(page.sessions, format),
    },
    page.bounceRate === null
      ? null
      : { label: t("bounce"), value: formatRate(page.bounceRate, format) },
    page.visitDurationSeconds === null
      ? null
      : { label: t("duration"), value: formatDuration(page.visitDurationSeconds, t) },
    page.scrollDepth === null
      ? null
      : { label: t("scrollDepth"), value: formatRate(page.scrollDepth, format) },
  ];
  return stats.filter((stat): stat is Stat => stat !== null);
}

function LandingPagePerformanceCard({
  pages,
  connectedProviders,
}: Readonly<{ pages: PageTrafficSnapshotLike[]; connectedProviders: readonly string[] }>) {
  const { open, toggle } = useSectionDisclosure("landing-performance");
  const t = useTranslations("projectRankTracker.keywordDetail.traffic");
  const format = useFormatter();
  const firstPath = pages[0]?.path ?? "/";

  return (
    <Card className="rounded-card" size="lg">
      <KeywordTrafficHeader
        title={t("landingPerformance")}
        description={t("allTraffic", { path: firstPath })}
        open={open}
        toggle={toggle}
      />
      <div className={sectionBodyClassName} hidden={!open}>
        <div className="mt-3 grid gap-3">
          {pages.map((page) => (
            <section
              className="rounded-control border border-border bg-bg-elev p-3"
              key={`${page.provider}:${page.path}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <AnalyticsProviderBadge
                  provider={page.provider}
                  connected={connectedProviders.includes(page.provider)}
                />
                <span className="font-sans tabular-nums text-[11.5px] text-fg">{page.path}</span>
                <span className="font-sans tabular-nums text-[10.5px] text-fg-muted">
                  {t("lastDays", { days: page.windowDays })}
                  {" · "}
                  {t("dataThrough", {
                    date: format.dateTime(page.date, { dateStyle: "medium", timeZone: "UTC" }),
                  })}
                </span>
              </div>
              <StatGrid stats={optionalPageStats(page, format, t)} t={t} />
            </section>
          ))}
        </div>
      </div>
    </Card>
  );
}

function inferredTrafficState(traffic: KeywordTrafficDetail): KeywordDetailTrafficState {
  if (traffic.query && traffic.pages.length) return "both";
  if (traffic.query) return "gsc_only";
  return traffic.hasSearchConsoleConnection ? "awaiting_sync" : "not_connected";
}

export function KeywordTrafficCard({
  canSync,
  projectRef,
  syncTrafficAction,
  traffic,
  trafficState,
}: Readonly<KeywordTrafficCardProps>) {
  const t = useTranslations("projectRankTracker.keywordDetail.traffic");
  const landingDisclosure = useSectionDisclosure("landing-performance");
  const state = trafficState ?? inferredTrafficState(traffic);
  const connectedProviders =
    traffic.connectedProviders ?? (traffic.hasSearchConsoleConnection ? ["gsc"] : []);
  const search =
    state === "awaiting_sync" || state === "not_connected" ? (
      <SearchPerformanceEmpty connected={state === "awaiting_sync"} projectRef={projectRef} />
    ) : traffic.query ? (
      <SearchPerformanceCard
        query={traffic.query}
        connected={connectedProviders.includes(traffic.query.provider)}
      />
    ) : null;

  const hasPageAnalytics =
    traffic.pages.length > 0 ||
    traffic.connectedProviders?.some((provider) => ["ga4", "plausible"].includes(provider));
  const searchFirst = Boolean(
    traffic.query || traffic.hasSearchConsoleConnection || !hasPageAnalytics,
  );
  return (
    <div className="grid gap-4">
      <KeywordTrafficSync
        canSync={canSync}
        connected={traffic.hasAnalyticsConnection}
        connectedProviders={connectedProviders}
        hasData={Boolean(traffic.query) || traffic.pages.length > 0}
        projectRef={projectRef}
        syncAction={syncTrafficAction}
      />
      {searchFirst ? search : null}
      {traffic.pages.length ? (
        <LandingPagePerformanceCard pages={traffic.pages} connectedProviders={connectedProviders} />
      ) : traffic.connectedProviders?.some((provider) =>
          ["ga4", "plausible"].includes(provider),
        ) ? (
        <Card className="rounded-card" size="lg">
          <KeywordTrafficHeader
            title={t("landingPerformance")}
            open={landingDisclosure.open}
            toggle={landingDisclosure.toggle}
          />
          <div className={sectionBodyClassName} hidden={!landingDisclosure.open}>
            <div className="mt-2 flex flex-wrap gap-2">
              {traffic.connectedProviders
                .filter((provider) => provider !== "gsc")
                .map((provider) => (
                  <AnalyticsProviderBadge
                    key={provider}
                    provider={provider}
                    connected={connectedProviders.includes(provider)}
                  />
                ))}
            </div>
            <p className="mb-0 mt-3 text-[13px] leading-5 text-fg-muted">
              {traffic.pagePaths?.length
                ? t("landingEmpty", { path: traffic.pagePaths.join(", ") })
                : t("landingNeedsUrl")}
            </p>
          </div>
        </Card>
      ) : null}
      {!searchFirst ? search : null}
    </div>
  );
}
