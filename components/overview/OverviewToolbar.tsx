"use client";

import { useDashboardToolbarControls } from "@/components/dashboard-layout/DashboardToolbarContext";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Toolbar } from "@/components/shell/Toolbar";
import { Button } from "@/components/ui/Button";
import { MenuItem } from "@/components/ui/MenuItem";
import { MenuSelect, type MenuSelectOption } from "@/components/ui/MenuSelect";
import { menuSelectRowStyle } from "@/components/ui/MenuSelectOptionItem";
import { appPath } from "@/lib/routing/app-path";
import { CalendarBlankIcon as CalendarBlank } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { TagIcon as Tag } from "@phosphor-icons/react/dist/csr/Tag";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { OverviewView } from "./types";

type SelectedFilters = OverviewView["toolbar"];

const ALL_TAGS = "__all__";

function tagOptions(allTags: string, tags: readonly string[]): MenuSelectOption[] {
  return [{ label: allTags, value: ALL_TAGS }, ...tags.map((tag) => ({ label: tag, value: tag }))];
}

export function OverviewToolbar({
  canCreateKeyword = true,
  initialSelected,
  placement = "page",
  projectRef,
}: Readonly<{
  canCreateKeyword?: boolean;
  initialSelected?: SelectedFilters;
  placement?: "page" | "content" | "inline";
  projectRef: string;
}>) {
  const t = useTranslations("projectDashboard.toolbar");
  const dashboardControls = useDashboardToolbarControls();
  const { readOnly } = useProjectWriteMode();
  const inline = placement === "inline";
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const range = searchParams.get("range");
  const tag = searchParams.get("tag");
  const selected = initialSelected ?? {
    availableTags: tag ? [tag] : [],
    rangeValue: range === "7d" || range === "90d" ? range : "28d",
    tagValue: tag,
  };
  const rangeOptions: readonly MenuSelectOption[] = [
    { label: t("last7Days"), value: "7d" },
    { label: t("last28Days"), value: "28d" },
    { label: t("last90Days"), value: "90d" },
  ];

  function pushFilter(key: "range" | "tag", value: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    const defaults = { range: "28d", tag: null } satisfies Record<"range" | "tag", string | null>;
    if (value === defaults[key] || value === null) {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <div
      className={
        placement === "page" ? "-mx-4 -mt-4 mb-5.5 sm:-mx-5 lg:-mx-7 lg:-mt-5.5" : undefined
      }
    >
      <Toolbar
        className={
          inline
            ? "border-0 bg-transparent px-0 py-0 sm:px-0 lg:px-0"
            : placement === "content"
              ? "px-0 sm:px-0 lg:px-0"
              : undefined
        }
        wrapControls={inline}
        action={
          canCreateKeyword ? (
            <Button
              component={Link}
              href={appPath(projectRef, "rank-tracker?add=1")}
              size="sm"
              startIcon={<Plus size={15} weight="regular" />}
              className="whitespace-nowrap"
              style={inline ? undefined : { height: 37, minHeight: 37 }}
              variant="primary"
            >
              <span className="hidden sm:inline">{t("addKeyword")}</span>
              <span className="sm:hidden">{t("add")}</span>
            </Button>
          ) : null
        }
      >
        {inline ? dashboardControls?.preset : null}
        <MenuSelect
          ariaLabel={t("dateRangeAriaLabel")}
          leadingIcon={
            <CalendarBlank weight="regular" aria-hidden className="text-fg-muted" size={15} />
          }
          onChange={(value) => pushFilter("range", value)}
          options={rangeOptions}
          triggerClassName="overview-toolbar-filter"
          value={selected.rangeValue}
        />
        <MenuSelect
          ariaLabel={t("tagAriaLabel")}
          leadingIcon={<Tag weight="regular" aria-hidden className="text-fg-muted" size={15} />}
          menuFooter={
            canCreateKeyword && !readOnly && initialSelected?.availableTags.length === 0 ? (
              <MenuItem
                className="w-full"
                component={Link}
                href={appPath(projectRef, "settings", "tags?add=1")}
                style={menuSelectRowStyle}
              >
                <span className="text-fg">{t("createTag")}</span>
              </MenuItem>
            ) : null
          }
          onChange={(value) => pushFilter("tag", value === ALL_TAGS ? null : value)}
          options={tagOptions(t("allTags"), selected.availableTags)}
          triggerClassName="overview-toolbar-filter"
          value={selected.tagValue ?? ALL_TAGS}
        />
        {inline ? dashboardControls?.customization : null}
      </Toolbar>
    </div>
  );
}
