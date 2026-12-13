"use client";

import { track } from "@/lib/analytics/client";
import { type AnalyticsControlId, analyticsControlModule } from "@/lib/analytics/controls";
import { cn } from "@/lib/ui/cn";
import {
  type ChangeEvent,
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  useId,
} from "react";

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> & {
  analytics?: { control: AnalyticsControlId };
  containerClassName?: string;
  controlClassName?: string;
  description?: ReactNode;
  inputClassName?: string;
  label?: ReactNode;
  labelClassName?: string;
};

const inputClass =
  "peer col-start-1 row-start-1 m-0 size-full cursor-pointer appearance-none rounded-control " +
  "border-[1.5px] border-border-control bg-transparent transition-colors " +
  "hover:border-border-control-hover checked:border-accent-solid checked:bg-accent-solid focus-visible:outline focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-accent-solid disabled:cursor-not-allowed " +
  "disabled:hover:border-border-control";

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  {
    analytics,
    className,
    containerClassName,
    controlClassName,
    description,
    disabled,
    id,
    inputClassName,
    label,
    labelClassName,
    onChange,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange?.(event);
    if (analytics) {
      track("ui_option_selected", {
        control: analytics.control,
        module: analyticsControlModule(analytics.control),
        value: event.currentTarget.checked,
      });
    }
  }
  const input = (
    <span
      className={cn(
        "relative inline-grid size-4 shrink-0 place-items-center",
        // Centre the 16px box on the 20px first line of an adjacent label.
        (label || description) && "mt-0.5",
        disabled && "opacity-55",
        controlClassName,
      )}
    >
      <input
        className={cn(inputClass, inputClassName)}
        disabled={disabled}
        id={inputId}
        onChange={handleChange}
        ref={ref}
        type="checkbox"
        {...props}
      />
      <svg
        aria-hidden="true"
        className="pointer-events-none col-start-1 row-start-1 size-[68%] text-primary-contrast opacity-0 transition-opacity peer-checked:opacity-100"
        fill="none"
        focusable="false"
        viewBox="0 0 16 16"
      >
        <path
          d="m3.2 8.3 3 2.8 6.6-6.2"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.25"
        />
      </svg>
    </span>
  );

  if (!label && !description) {
    return input;
  }

  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 text-fg",
        disabled && "cursor-not-allowed text-fg-muted",
        containerClassName,
        className,
      )}
      htmlFor={inputId}
    >
      {input}
      <span className="min-w-0">
        {label ? (
          <span className={cn("block text-[13.5px] font-semibold leading-5", labelClassName)}>
            {label}
          </span>
        ) : null}
        {description ? (
          <span className="mt-1 block text-xs leading-5 text-fg-muted">{description}</span>
        ) : null}
      </span>
    </label>
  );
});
