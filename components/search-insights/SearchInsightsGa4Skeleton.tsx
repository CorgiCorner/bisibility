"use client";

import { inputActionSizeClassName, inputControlSizeClassName } from "@/components/ui/input-styles";
import { googlePropertyInsightsFailureMessage } from "@/lib/integrations/google-property-failure";
import { cn } from "@/lib/ui/cn";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ga4FailureMessage } from "./SearchInsightsGa4PropertyPicker";
import { useGa4ConnectDismissed } from "./SearchInsightsSessionsCard";
import type { SearchInsightsGa4CardSkeletonSpec } from "./search-insights-skeleton-layout";

const BAR = "motion-safe:animate-pulse rounded-control bg-bg-sunken";
const BAR_ON_SUNKEN = "motion-safe:animate-pulse rounded-control bg-border";

export function SkeletonTextReserve({
  barClassName = BAR,
  className,
  text,
}: Readonly<{ barClassName?: string; className?: string; text: ReactNode }>) {
  return (
    <span className={cn("relative block min-w-0 max-w-full", className)}>
      <span className="invisible block select-none">{text}</span>
      <span className={cn(barClassName, "pointer-events-none absolute inset-0")} />
    </span>
  );
}

function SkeletonButtonReserve({
  className,
  label,
  size = "sm",
  variant = "secondary",
}: Readonly<{
  className?: string;
  label: string;
  size?: "input" | "md" | "sm";
  variant?: "ghost" | "secondary";
}>) {
  const ghost = variant === "ghost";
  const sizeClass =
    size === "input"
      ? inputActionSizeClassName
      : size === "md"
        ? ghost
          ? "min-h-9 px-[9px] py-[7px] text-[13px] leading-[1.25]"
          : "min-h-9 px-4 py-2 text-[13px] leading-[1.25]"
        : ghost
          ? "min-h-8.5 px-1.5 py-[5px] text-[12.5px] leading-[1.25]"
          : "min-h-8.5 px-3 py-1.5 text-[12.5px] leading-[1.25]";
  return (
    <span
      className={cn(
        BAR,
        "inline-flex min-w-16 items-center justify-center font-sans font-semibold",
        !ghost && "border border-transparent",
        sizeClass,
        className,
      )}
    >
      <span className="invisible select-none">{label}</span>
    </span>
  );
}

function SkeletonCalloutReserve({ text }: Readonly<{ text: string }>) {
  return (
    <div className="m-0 flex items-start gap-2 rounded-control border border-border bg-bg-elev px-3 py-2.5 text-[12.5px] leading-[1.5]">
      <span className={cn(BAR, "mt-0.5 h-[15px] w-[15px] shrink-0 rounded-full")} />
      <SkeletonTextReserve className="flex-1 break-words" text={text} />
    </div>
  );
}

function externalLinkReserve(chunks: ReactNode) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {chunks}
      <span className="inline-block h-[13px] w-[13px] shrink-0" />
    </span>
  );
}

export function SearchInsightsHiddenSessionsSkeleton() {
  const t = useTranslations("projectSearchInsights.copy");
  return (
    <div className="flex px-0.5" data-search-insights-hidden-sessions-skeleton="">
      <SkeletonTextReserve className="text-ui-caption" text={t("clicksToSessionsHidden")} />
    </div>
  );
}

function SearchInsightsGa4ManualSkeleton({
  card,
}: Readonly<{ card: Extract<SearchInsightsGa4CardSkeletonSpec, { kind: "oauth-manual" }> }>) {
  const t = useTranslations("projectSearchInsights.copy");
  const tOauth = useTranslations("projectIntegrations.oauth");
  const discover = card.failure ? (
    googlePropertyInsightsFailureMessage(card.failure, t)
  ) : card.failureClass ? (
    <span className="flex flex-col gap-1">
      <span>{t("ga4DiscoveryFailed")}</span>
      <span>{ga4FailureMessage(card.failureClass, t)}</span>
    </span>
  ) : (
    (card.error ?? t("ga4EmptyProperties"))
  );

  return (
    <div
      className="flex w-full flex-col overflow-hidden rounded-card border border-border bg-bg-elev"
      data-search-insights-ga4-card-skeleton="oauth-manual"
    >
      <div className="grid gap-3 p-4 md:grid-cols-2">
        <div className="flex items-start gap-3">
          <span className={cn(BAR, "h-10 w-10 shrink-0")} />
          <div className="flex min-w-0 flex-1 flex-col items-start">
            <SkeletonTextReserve
              className="text-ui-body font-semibold"
              text={t("ga4PickerTitle")}
            />
            <SkeletonTextReserve
              className="mt-1 text-ui-caption leading-normal"
              text={t("ga4PickerPromise")}
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex gap-2 rounded-control bg-bg-sunken px-3 py-2.5 text-[12px] leading-5">
            <span className={cn(BAR_ON_SUNKEN, "mt-0.5 h-[15px] w-[15px] shrink-0 rounded-full")} />
            <SkeletonTextReserve barClassName={BAR_ON_SUNKEN} className="flex-1" text={discover} />
          </div>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col items-start gap-[7px]">
              <SkeletonTextReserve
                className="text-[10px] uppercase tracking-[0.5px]"
                text={tOauth("ga4PropertyId")}
              />
              <div
                className={cn(
                  BAR,
                  "w-full border border-transparent px-[13px] py-[11px] text-[13px]",
                )}
              >
                <span className="invisible select-none">123456789</span>
              </div>
            </div>
            <SkeletonTextReserve
              className="text-[11.5px] leading-5"
              text={tOauth.rich("ga4PropertyHelp", {
                measurementGuide: externalLinkReserve,
                propertyGuide: externalLinkReserve,
              })}
            />
            <SkeletonButtonReserve
              className="self-start"
              label={tOauth("useEnteredProperty")}
              size="input"
            />
          </div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-3 border-t border-border px-4 py-3">
        <SkeletonButtonReserve label={t("notNow")} size="input" variant="ghost" />
        {card.hasError ? <SkeletonButtonReserve label={t("retry")} size="input" /> : null}
      </div>
    </div>
  );
}

export function SearchInsightsGa4Skeleton({
  card,
  projectId,
}: Readonly<{ card: SearchInsightsGa4CardSkeletonSpec; projectId?: string }>) {
  const t = useTranslations("projectSearchInsights.copy");
  const dismissed = useGa4ConnectDismissed(card.kind === "connect" ? projectId : undefined);
  if (card.kind === "none" || (card.kind === "connect" && dismissed)) return null;

  if (card.kind === "oauth-error") {
    return (
      <div
        className="flex flex-col gap-3 rounded-card border border-border bg-bg-elev p-4"
        data-search-insights-ga4-card-skeleton="oauth-error"
      >
        <div className="flex flex-col items-start">
          <SkeletonTextReserve
            className="text-ui-body font-semibold"
            text={t("ga4ConnectionTitle")}
          />
          <SkeletonTextReserve className="mt-1 text-ui-caption" text={t("ga4ConnectionFailed")} />
        </div>
        <SkeletonCalloutReserve text={card.error} />
        <div>
          <SkeletonButtonReserve label={t("tryConnectingAgain")} />
        </div>
      </div>
    );
  }

  if (card.kind === "oauth-reauth") {
    return (
      <div
        className="flex flex-col gap-3 rounded-card border border-border p-4"
        data-search-insights-ga4-card-skeleton="oauth-reauth"
      >
        <SkeletonCalloutReserve
          text={
            card.failure
              ? googlePropertyInsightsFailureMessage(card.failure, t)
              : t("reauthRequired")
          }
        />
        <div className="flex justify-end gap-2">
          <SkeletonButtonReserve label={t("notNow")} size="md" variant="ghost" />
          <SkeletonButtonReserve label={t("tryConnectingAgain")} size="md" />
        </div>
      </div>
    );
  }

  if (card.kind === "oauth-manual") {
    return <SearchInsightsGa4ManualSkeleton card={card} />;
  }

  if (card.kind === "oauth-select") {
    return (
      <div
        className="flex w-full flex-col overflow-hidden rounded-card border border-border bg-bg-elev"
        data-search-insights-ga4-card-skeleton="oauth-select"
      >
        <div className="grid gap-3 p-4 md:grid-cols-2">
          <div className="flex items-start gap-3">
            <span className={cn(BAR, "h-10 w-10 shrink-0")} />
            <div className="flex min-w-0 flex-1 flex-col items-start">
              <SkeletonTextReserve
                className="text-ui-body font-semibold"
                text={t("ga4PickerTitle")}
              />
              <SkeletonTextReserve
                className="mt-1 text-ui-caption leading-normal"
                text={t("ga4PickerPromise")}
              />
            </div>
          </div>
          <div className="flex min-w-0 flex-col items-start">
            <SkeletonTextReserve text={t("ga4PickerProperty")} />
            <div
              className={cn(
                BAR,
                "mt-1.5 w-full border border-transparent",
                inputControlSizeClassName,
              )}
            >
              <span className="invisible select-none">{t("ga4PropertyAriaLabel")}</span>
            </div>
            <SkeletonTextReserve
              className="mt-1.5 min-h-6 text-[11.5px] leading-5"
              text={t("ga4PickerManual")}
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-border px-4 py-3">
          <SkeletonButtonReserve label={t("notNow")} size="input" variant="ghost" />
          {card.hasError ? <SkeletonButtonReserve label={t("retry")} size="input" /> : null}
          <SkeletonButtonReserve label={t("useThisProperty")} size="input" />
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-card border border-dashed border-border-control px-4 py-3"
      data-search-insights-ga4-card-skeleton="connect"
    >
      <span className={cn(BAR, "h-9.5 w-9.5 shrink-0")} />
      <span className="flex min-w-48 flex-1 flex-col items-start gap-0.5">
        <SkeletonTextReserve
          className="text-ui-body font-semibold"
          text={t("sessionsConnectTitle")}
        />
        <SkeletonTextReserve
          className="text-ui-caption leading-normal"
          text={t("sessionsConnectBody")}
        />
      </span>
      <SkeletonButtonReserve className="ml-auto shrink-0" label={t("connect")} />
      <span
        className={cn(
          BAR,
          "inline-flex min-h-7 shrink-0 items-center justify-center rounded-full p-1.25",
        )}
      >
        <span className="h-[15px] w-[15px]" />
      </span>
    </div>
  );
}
