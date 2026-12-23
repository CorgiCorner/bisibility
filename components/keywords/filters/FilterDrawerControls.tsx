import { FormField } from "@/components/ui/FieldLabel";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import type { KeywordFilters } from "@/lib/keywords/keyword-filter-model";
import { CheckIcon as Check } from "@phosphor-icons/react/dist/csr/Check";
import { TextAaIcon as TextAa } from "@phosphor-icons/react/dist/csr/TextAa";
import { useTranslations } from "next-intl";
import { type ComponentType, type ReactNode, useId } from "react";

export type FilterIcon = ComponentType<{
  className?: string;
  size?: number;
  weight?: "regular" | "bold";
}>;

export function toggleFilterValue<T extends string>(values: T[], value: T) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function FilterSection({
  children,
  title,
}: Readonly<{
  children: ReactNode;
  icon: FilterIcon;
  title: string;
}>) {
  return (
    <section className="border-b border-border py-4.5 last:border-b-0 last:pb-1">
      <div
        data-replay-label
        className="font-sans tabular-nums text-[11px] uppercase tracking-[0.6px] text-fg-muted"
      >
        {title}
      </div>
      {children}
    </section>
  );
}

export function FilterCheckTile({
  active,
  count,
  icon: Icon,
  label,
  onClick,
}: Readonly<{
  active: boolean;
  count?: number;
  icon?: FilterIcon;
  label: string;
  onClick: () => void;
}>) {
  return (
    <button
      className={`flex items-center gap-[9px] rounded-control border bg-bg-elev px-[11px] py-[9px] text-left outline-none transition-colors hover:border-border-control-hover focus-visible:border-accent ${
        active ? "border-accent" : "border-border-control"
      }`}
      onClick={onClick}
      aria-pressed={active}
      style={{
        backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elev)",
      }}
      type="button"
    >
      <span
        className={`grid h-[17px] w-[17px] shrink-0 place-items-center rounded-control border-[1.5px] ${
          active ? "border-accent" : "border-border-control"
        }`}
        style={{
          backgroundColor: active ? "var(--accent-solid)" : "var(--bg-elev)",
        }}
      >
        {active ? <Check className="text-accent-on-solid" size={11} weight="regular" /> : null}
      </span>
      {Icon ? <Icon className="shrink-0 text-fg-muted" size={14} /> : null}
      <span className="min-w-0 flex-1 break-words text-[12.5px] font-medium leading-tight text-fg">
        {label}
      </span>
      {typeof count === "number" ? (
        <span className="font-sans tabular-nums text-[11px] text-fg-muted">{count}</span>
      ) : null}
    </button>
  );
}

export function FilterSwitchRow({
  active,
  description,
  label,
  onChange,
}: Readonly<{
  active: boolean;
  description: string;
  label: string;
  onChange: () => void;
}>) {
  const descriptionId = useId();
  return (
    <Switch
      aria-describedby={descriptionId}
      aria-label={label}
      checked={active}
      className="flex w-full flex-row-reverse items-center justify-between gap-3 border-0 bg-transparent p-0 text-fg"
      description={<span id={descriptionId}>{description}</span>}
      label={label}
      labelClassName="font-medium"
      onChange={onChange}
    />
  );
}

export function FilterSegment<T extends string>({
  ariaLabel,
  onChange,
  options,
  value,
}: Readonly<{
  ariaLabel: string;
  onChange: (value: T) => void;
  options: readonly { id: T; label: string }[];
  value: T;
}>) {
  const segmentedOptions = options.map(({ id, label }) => ({ label, value: id }));

  return (
    <div
      aria-label={ariaLabel}
      className={options.length > 4 ? "[&>fieldset>div]:!grid-cols-3" : undefined}
      role="radiogroup"
    >
      <SegmentedControl
        ariaLabel={ariaLabel}
        onChange={onChange}
        options={segmentedOptions}
        size="toolbar"
        value={value}
      />
    </div>
  );
}

export function FilterSelect<T extends string>({
  label,
  onChange,
  options,
  value,
}: Readonly<{
  label: string;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  value: T;
}>) {
  return (
    <FormField label={label} className="content-start justify-items-start">
      <MenuSelect
        ariaLabel={label}
        options={options}
        value={value}
        onChange={(next) => {
          const option = options.find((option) => option.value === next);
          if (option) onChange(option.value);
        }}
      />
    </FormField>
  );
}

type KeywordAttributes = Pick<KeywordFilters, "contains" | "volMin" | "volMax">;
export function KeywordAttributeFilters({
  filters,
  onChange,
}: Readonly<{
  filters: KeywordAttributes;
  onChange: (patch: Partial<KeywordAttributes>) => void;
}>) {
  const t = useTranslations("projectRankTracker.keywordImport.management.filters");
  return (
    <FilterSection icon={TextAa} title={t("keywordAttributes")}>
      <div className="mb-2 mt-[13px] flex items-center justify-between">
        <span className="text-[12px] text-fg-muted">{t("searchVolume")}</span>
        <span className="font-sans tabular-nums text-[11px] font-semibold text-accent-text">
          {t("volumeRange", {
            maximum: filters.volMax,
            minimum: filters.volMin,
            isCapped: filters.volMax >= 50 ? "yes" : "other",
          })}
        </span>
      </div>
      <Slider
        getAriaLabel={(index) => t(index === 0 ? "volumeMinimumAria" : "volumeMaximumAria")}
        max={50}
        min={0}
        onValueChange={(value) => {
          const [volMin, volMax] = value as number[];
          onChange({ volMax, volMin });
        }}
        style={{ color: "var(--accent)", marginLeft: 4, marginRight: 4 }}
        value={[filters.volMin, filters.volMax]}
      />
      <div className="flex justify-between font-sans tabular-nums text-[10px] text-fg-muted">
        <span>{t("volumeMinimum")}</span>
        <span>{t("volumeMaximum")}</span>
      </div>
      <label className="mt-4 block text-[12px] text-fg-muted" htmlFor="keyword-contains">
        {t("keywordContains")}
      </label>
      <div className="mt-2 flex items-center gap-2 rounded-control border border-border-control bg-transparent px-[11px] py-2 transition-colors focus-within:border-accent">
        <TextAa weight="regular" className="text-fg-muted" size={14} />
        <input
          className="min-w-0 flex-1 bg-transparent font-sans tabular-nums text-[12.5px] text-fg outline-none focus-visible:outline-none"
          id="keyword-contains"
          onChange={(event) => onChange({ contains: event.target.value })}
          placeholder={t("keywordContainsPlaceholder")}
          value={filters.contains}
        />
      </div>
    </FilterSection>
  );
}
