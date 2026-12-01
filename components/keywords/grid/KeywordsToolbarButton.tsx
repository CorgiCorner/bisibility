import { Button, type ButtonProps } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import { toolbarControlClassName } from "@/components/ui/toolbar-control-styles";
import { cn } from "@/lib/ui/cn";
export const toolbarSecondaryIconClassName = "text-fg-muted";

type KeywordsToolbarButtonProps = ButtonProps & {
  label: string;
  labelFrom?: "always" | "md";
  showTooltip: boolean;
};

export function KeywordsToolbarButton({
  children,
  label,
  labelFrom = "md",
  showTooltip,
  size = "sm",
  style,
  className,
  ...props
}: KeywordsToolbarButtonProps) {
  const labelClassName = labelFrom === "always" ? "inline" : "hidden md:inline";
  const button = (
    <span className="inline-flex shrink-0">
      <Button
        aria-label={label}
        className={cn(
          "shrink-0 whitespace-nowrap",
          labelFrom === "md" && "w-8.5 min-w-0 gap-0 px-0 md:w-auto md:gap-2 md:px-3",
          props.variant === "secondary" && toolbarControlClassName,
          props.variant === "secondary" && "[&_[data-button-start-icon]]:text-fg-muted",
          className,
        )}
        size={size}
        style={{
          ...style,
          ...(props.variant === "secondary"
            ? { color: "var(--fg)", fontSize: "12.5px", fontWeight: 400 }
            : {}),
        }}
        {...props}
        variant={props.variant === "secondary" ? "outline" : props.variant}
      >
        <span className={labelClassName} data-toolbar-label="">
          {label}
        </span>
        {children}
      </Button>
    </span>
  );

  if (props.disabled || !showTooltip) return button;
  return (
    <span className="inline-flex shrink-0" data-toolbar-tooltip="true" data-tooltip-label={label}>
      <Tooltip content={label} placement="bottom">
        {button}
      </Tooltip>
    </span>
  );
}
