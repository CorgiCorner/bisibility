"use client";

import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FieldLabel";
import { MenuItem } from "@/components/ui/MenuItem";
import { MenuMultiSelect } from "@/components/ui/MenuMultiSelect";
import { MenuSelect, type MenuSelectOption } from "@/components/ui/MenuSelect";
import { languageDisplayName, regionDisplayName } from "@/lib/i18n/display-names";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import type { ProjectDefaultMarket } from "@/lib/serp/default-market";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useLocale, useTranslations } from "next-intl";
import { type Ref, useId } from "react";

type KeywordMarket = ProjectMarketsView["markets"][number];
export type KeywordMarketDefault = Pick<ProjectDefaultMarket, "displayName" | "locationKey">;

type KeywordMarketFieldProps = {
  label: string;
  markets: readonly KeywordMarket[];
} & (
  | {
      multiple: true;
      onChange: (keys: string[]) => void;
      onNewMarket?: () => void;
      emptyHint: string;
      controlRef?: Ref<HTMLButtonElement>;
      values: readonly string[];
    }
  | {
      multiple?: false;
      defaultMarket: KeywordMarketDefault;
      disabled?: boolean;
      onChange: (key: string) => void;
      value: string;
    }
);

export function KeywordMarketField(props: Readonly<KeywordMarketFieldProps>) {
  const { label, markets } = props;
  const locale = useLocale();
  const t = useTranslations("shared.markets");
  const id = useId();
  const summaryId = `${id}-selection`;
  const options = markets.map<MenuSelectOption>((market) => ({
    label: [
      regionDisplayName(market.countryCode, market.displayName, locale),
      languageDisplayName(market.languageCode, market.languageLabel, locale),
    ].join(" / "),
    secondary: [
      market.status === "paused" ? t("paused") : null,
      market.researchAvailable ? null : t("noVolume"),
    ]
      .filter(Boolean)
      .join(" · "),
    stackedSecondary: true,
    value: market.canonicalKey,
  }));

  if (props.multiple) {
    const { controlRef, emptyHint, onChange, onNewMarket, values } = props;
    const selected = options.filter((option) => values.includes(option.value));
    const summary =
      selected.length > 1
        ? t("selected", { count: selected.length })
        : (selected[0]?.label ?? t("chooseMarket"));
    if (options.length === 0) {
      return (
        <FormField label={label} caption={emptyHint}>
          {onNewMarket ? (
            <Button
              className="justify-self-start"
              onClick={onNewMarket}
              ref={controlRef}
              size="input"
              startIcon={<Plus aria-hidden size={15} weight="regular" />}
              variant="outline"
            >
              {t("newMarket")}
            </Button>
          ) : null}
        </FormField>
      );
    }

    return (
      <FormField htmlFor={id} label={label}>
        <span className="sr-only" id={summaryId}>
          {summary}
        </span>
        <MenuMultiSelect
          ariaDescribedBy={summaryId}
          ariaLabel={label}
          id={id}
          matchTriggerWidth
          menuFooter={
            onNewMarket ? (
              <div className="border-t border-border pt-1">
                <MenuItem leadingIcon={<Plus size={15} weight="regular" />} onSelect={onNewMarket}>
                  {t("newMarket")}
                </MenuItem>
              </div>
            ) : null
          }
          minSelected={0}
          onChange={(keys) =>
            onChange(options.filter(({ value }) => keys.includes(value)).map(({ value }) => value))
          }
          options={options}
          ref={controlRef}
          searchPlaceholder={t("searchMarkets")}
          searchable={options.length > 7}
          size="input"
          summary={() => summary}
          values={values}
        />
      </FormField>
    );
  }

  const { defaultMarket, disabled, onChange, value } = props;
  if (!options.some((option) => option.value === defaultMarket.locationKey)) {
    options.unshift({ label: defaultMarket.displayName, value: defaultMarket.locationKey });
  }
  return (
    <FormField htmlFor={id} label={label}>
      <span className="sr-only" id={summaryId}>
        {options.find((option) => option.value === value)?.label}
      </span>
      <MenuSelect
        ariaDescribedBy={summaryId}
        ariaLabel={label}
        disabled={disabled}
        id={id}
        matchTriggerWidth
        onChange={onChange}
        options={options}
        searchPlaceholder={t("searchMarkets")}
        searchable={options.length > 7}
        size="input"
        value={value}
      />
    </FormField>
  );
}
