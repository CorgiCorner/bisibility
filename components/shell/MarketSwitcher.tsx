"use client";

import { ContextSwitcherTrigger } from "@/components/shell/ContextSwitcherTrigger";
import { ALL_MARKETS_VALUE, MarketSwitcherMenu } from "@/components/shell/MarketSwitcherMenu";
import { Popup as Popover } from "@/components/ui/Popup";
import { Tooltip } from "@/components/ui/Tooltip";
import type { HeaderContextMarket } from "@/lib/markets/header-context";
import { marketSwitchDestination } from "@/lib/markets/header-context";
import { newMarketDestination } from "@/lib/markets/market-routes";
import { contextFreePathname, type ProjectRef } from "@/lib/routing/app-path";
import { UI_RADIUS_ROLES } from "@/lib/ui/design-role-tokens";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { flushSync } from "react-dom";

const PAPER_STYLE = {
  backgroundColor: "var(--bg-elev)",
  border: "1px solid var(--border-control)",
  borderRadius: UI_RADIUS_ROLES.card,
  boxShadow: "none",
  color: "var(--fg)",
  marginTop: "6px",
} as const;

export type MarketSwitcherProps = Readonly<{
  market?: HeaderContextMarket;
  onSelectMarket?: (value: string) => void;
  /** Null hides creation; a callback keeps creation in the current page's flow. */
  onAddMarket?: (() => void) | null;
  showAllMarkets?: boolean;
  markets: readonly HeaderContextMarket[];
  pathname: string;
  projectRef: ProjectRef;
}>;

/**
 * The market the reader is inside, and the way to another one. It follows `TargetSwitcher`: a
 * quiet control beside the title whose accessible name is the market itself.
 *
 * The popover is a dialog rather than a menu because it holds three different things - a field,
 * a list and an action - and a menu that contains a text input is a menu in name only.
 */
export function MarketSwitcher({
  market,
  markets,
  onSelectMarket,
  onAddMarket,
  showAllMarkets = true,
  pathname,
  projectRef,
}: MarketSwitcherProps) {
  const t = useTranslations("shell.market");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startNavigation] = useTransition();
  const label = market?.name ?? (markets.length ? t("all") : t("noMarkets"));
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const open = Boolean(anchorEl);

  function close(restoreFocus: boolean) {
    const trigger = anchorEl;
    if (restoreFocus) {
      // Release the popover focus trap before handing focus back to the trigger.
      flushSync(() => setAnchorEl(null));
      trigger?.focus();
    } else {
      setAnchorEl(null);
    }
  }

  function navigate(path: string, allMarkets = false) {
    const search = new URLSearchParams();
    for (const key of ["device", "view"]) {
      const value = searchParams?.get(key);
      if (value !== null && value !== undefined) search.set(key, value);
    }
    if (allMarkets && (searchParams?.get("location") || search.get("view"))) {
      search.set("location", "");
    }
    const query = search.toString();
    const current = searchParams?.toString() ?? "";
    if (path === pathname && query === current) return;
    startNavigation(() => router.push(query ? `${path}?${query}` : path));
  }

  function select(value: string) {
    close(false);
    if (onSelectMarket) {
      onSelectMarket(value);
      return;
    }
    if (value === ALL_MARKETS_VALUE) {
      navigate(contextFreePathname(pathname), true);
      return;
    }
    if (value !== market?.ref) {
      navigate(marketSwitchDestination({ marketRef: value, pathname, projectRef }));
    }
  }

  return (
    <>
      <Tooltip content={label} semantics="description">
        <ContextSwitcherTrigger
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={label}
          // While the popover is open its own backdrop covers the trigger, so this cannot fire
          // as a second toggle: a click there closes through `onClose` and never reaches here.
          onClick={(event) => setAnchorEl(event.currentTarget)}
          open={open}
          pending={pending}
        >
          <span className="max-w-[100px] min-w-0 truncate sm:max-w-[240px]" data-market-name>
            {label}
          </span>
        </ContextSwitcherTrigger>
      </Tooltip>
      <Popover
        anchorEl={anchorEl}
        align="start"
        side="bottom"
        autoFocus={false}
        restoreFocus="escape"
        onClose={() => close(false)}
        open={open}
        contentProps={{ style: PAPER_STYLE }}
      >
        <MarketSwitcherMenu
          markets={markets}
          onAddMarket={
            onAddMarket === null
              ? undefined
              : () => {
                  close(false);
                  if (onAddMarket) onAddMarket();
                  else router.push(newMarketDestination(projectRef));
                }
          }
          onDismiss={() => close(true)}
          onSelect={select}
          selectedValue={market?.ref ?? ALL_MARKETS_VALUE}
          showAllMarkets={showAllMarkets}
        />
      </Popover>
    </>
  );
}
