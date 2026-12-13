"use client";

import type { LocationFieldValue } from "@/components/keywords/LocationField";
import { MenuMultiSelect } from "@/components/ui/MenuSelect";
import { type SerpDepth, type SerpDevice, serpDeviceValues } from "@/lib/serp/constants";
import { FIELD_HELP } from "@/lib/settings/field-help";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { OnboardingMarketDefinition } from "./OnboardingMarketDefinition";
import type { CreateOnboardingMarketAction } from "./onboarding-market-actions";
import { deviceSummary, MenuField, SerpDepthField } from "./StepScheduleFields";

const selectTriggerClass =
  "min-h-0 min-w-0 justify-end border-0 bg-transparent px-0 text-right text-sm hover:border-transparent focus-visible:border-transparent";

type TrackingDefaultsFieldsProps = {
  createMarketAction?: CreateOnboardingMarketAction;
  defaultCollapsed?: boolean;
  devices: SerpDevice[];
  errors?: { devices?: string; locations?: string };
  locations: LocationFieldValue[];
  onDepthChange: (depth: SerpDepth) => void;
  onDevicesChange: (devices: SerpDevice[]) => void;
  onLocationsChange: (locations: LocationFieldValue[]) => void;
  projectId: string;
  serpDepth: SerpDepth;
};

export function TrackingDefaultsFields({
  createMarketAction,
  defaultCollapsed = false,
  devices,
  errors,
  locations,
  onDepthChange,
  onDevicesChange,
  onLocationsChange,
  projectId,
  serpDepth,
}: Readonly<TrackingDefaultsFieldsProps>) {
  const t = useTranslations("onboarding.tracking");
  const deviceNames = useTranslations("shared.markets");
  const [expanded, setExpanded] = useState(!defaultCollapsed);
  const hasErrors = Boolean(errors?.locations || errors?.devices);
  const isOpen = expanded || hasErrors;
  const deviceOptions = serpDeviceValues.map((device) => ({
    label: deviceNames(device),
    value: device,
  }));
  const collapsedSummary = [
    locations.map((item) => item.displayName).join(", "),
    deviceSummary(
      deviceOptions.filter((option) => devices.includes(option.value)),
      t,
    ),
    t("depthOption", { depth: serpDepth }),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="mt-6 border-border border-t pt-5" data-analytics-mask>
      {defaultCollapsed ? (
        <button
          aria-expanded={isOpen}
          className="flex w-full items-center justify-between gap-3 rounded-control border border-border bg-bg-subtle px-3.5 py-2.5 text-left transition-colors hover:border-border-control-hover"
          data-testid="tracking-defaults-toggle"
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-fg">{t("title")}</span>
            <span className="mt-0.5 block truncate text-[12px] text-fg-muted">
              {collapsedSummary}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-fg-muted">
            {isOpen ? t("hideDefaults") : t("changeDefaults")}
            <CaretDown
              aria-hidden
              className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
              size={13}
              weight="regular"
            />
          </span>
        </button>
      ) : (
        <>
          <h3 className="m-0 text-[15px] font-semibold text-fg">{t("title")}</h3>
          <p className="m-0 mt-1 text-[12.5px] text-fg-muted">{t("description")}</p>
        </>
      )}
      {isOpen ? (
        <>
          <div className="mt-4 max-w-[560px]">
            <OnboardingMarketDefinition
              createMarketAction={createMarketAction}
              devices={devices}
              error={errors?.locations}
              onChange={onLocationsChange}
              projectId={projectId}
              values={locations}
            />
            <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
              <MenuField help={FIELD_HELP.device} label={t("devices")}>
                <MenuMultiSelect
                  analytics={{ control: "onboarding.tracking_devices" }}
                  ariaLabel={t("devices")}
                  onChange={(values) => onDevicesChange(values as SerpDevice[])}
                  options={deviceOptions}
                  summary={(selected) => deviceSummary(selected, t)}
                  triggerClassName={selectTriggerClass}
                  values={devices}
                />
              </MenuField>
              <SerpDepthField
                analytics={{ control: "onboarding.tracking_depth" }}
                depth={serpDepth}
                onChange={onDepthChange}
                triggerClassName={selectTriggerClass}
              />
            </div>
          </div>
          <p className="m-0 mt-3 text-[11.5px] text-fg-muted">{t("moreChecks")}</p>
          {errors?.devices ? (
            <p className="m-0 mt-2 text-[12px] text-red-text">{errors.devices}</p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
