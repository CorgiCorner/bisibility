"use client";

import {
  ContextSwitcherCaret,
  contextSwitcherTriggerClassName,
} from "@/components/shell/ContextSwitcherTrigger";
import { MenuItem } from "@/components/ui/MenuItem";
import { MenuMultiSelect } from "@/components/ui/MenuMultiSelect";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { menuSelectRowStyle } from "@/components/ui/MenuSelectOptionItem";
import { compactLocationLabel } from "@/lib/i18n/location-label";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { OverviewView } from "./types";

export function OverviewHeaderContext({
  addMarketHref,
  options,
}: Readonly<{
  addMarketHref?: string;
  options: OverviewView["toolbar"]["marketOptions"];
}>) {
  const t = useTranslations("projectDashboard.headerContext");
  const marketT = useTranslations("shell.market");
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const deviceValue = searchParams.get("device");
  const selectedDevice =
    deviceValue === "desktop" || deviceValue === "mobile" ? deviceValue : "all";
  const hasMarkets = options.length > 0;
  if (!hasMarkets && !addMarketHref) return null;
  const deviceScopeOptions = [
    { label: t("allDevices"), value: "all" },
    { label: t("desktop"), value: "desktop" },
    { label: t("mobile"), value: "mobile" },
  ];

  function changeMarkets(values: string[]) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("market");
    for (const value of values) params.append("market", value);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  function changeDevice(value: string) {
    if (value !== "all" && value !== "desktop" && value !== "mobile") return;
    const params = new URLSearchParams(searchParams.toString());
    if (value === "all") params.delete("device");
    else params.set("device", value);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: labelled header context, matching the shared shell slot
    <div aria-label={t("changeContext")} className="flex min-w-0 items-center gap-1" role="group">
      <MenuMultiSelect
        allLabel={hasMarkets ? t("allMarkets") : undefined}
        ariaLabel={t("markets")}
        menuFooter={
          addMarketHref ? (
            <MenuItem
              className="w-full"
              component={Link}
              href={addMarketHref}
              style={menuSelectRowStyle}
            >
              <span className="text-fg">{marketT("add")}</span>
            </MenuItem>
          ) : null
        }
        minSelected={0}
        onChange={changeMarkets}
        options={options.map((option) => ({
          ...option,
          label: compactLocationLabel(option.label),
        }))}
        placeholder={t("allMarkets")}
        summary={(markets) => {
          if (markets.length === 0) return t("allMarkets");
          if (markets.length === 1) return `${markets[0]?.label} · ${markets[0]?.secondary}`;
          return t("marketCount", { count: markets.length });
        }}
        trailingIcon={<ContextSwitcherCaret />}
        triggerClassName={`${contextSwitcherTriggerClassName} max-w-[116px] sm:max-w-[220px]`}
        values={searchParams.getAll("market")}
      />
      {hasMarkets ? (
        <MenuSelect
          ariaLabel={t("deviceScope")}
          onChange={changeDevice}
          options={deviceScopeOptions}
          trailingIcon={<ContextSwitcherCaret />}
          triggerClassName={`${contextSwitcherTriggerClassName} max-w-[108px] sm:max-w-none`}
          value={selectedDevice}
        />
      ) : null}
    </div>
  );
}
