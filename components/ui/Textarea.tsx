"use client";

import { cn } from "@/lib/ui/cn";
import { forwardRef, type TextareaHTMLAttributes } from "react";
import { inputClassName } from "./input-styles";

export type TextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "size"> & {
  density?: "default" | "compact";
  invalid?: boolean;
  resize?: "both" | "none" | "vertical";
};

/** Compact text matches the compact `Input` in dense app forms. */
const densityClass = {
  default:
    "min-h-[122px] px-[13px] py-3 text-[13px] leading-[1.7] placeholder:text-[13px] placeholder:leading-[1.7]",
  compact: "min-h-20 px-3 py-2 text-[12px] leading-5 placeholder:text-[12px] placeholder:leading-5",
} as const;

const resizeClass = {
  both: "resize",
  none: "resize-none",
  vertical: "resize-y",
} as const;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, density = "default", disabled, invalid = false, resize = "vertical", ...props },
  ref,
) {
  return (
    <textarea
      className={cn(
        inputClassName,
        "w-full rounded-control placeholder:text-fg-muted",
        densityClass[density],
        resizeClass[resize],
        invalid && "border-red focus:border-red",
        className,
      )}
      disabled={disabled}
      ref={ref}
      {...props}
    />
  );
});
