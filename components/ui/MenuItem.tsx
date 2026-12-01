"use client";
import { cn } from "@/lib/ui/cn";
import type { ComponentProps, ElementType, ReactNode } from "react";
import styles from "./overlay.module.css";
import { MenuItem as Item } from "./primitives/menu";
export type MenuItemProps = Omit<ComponentProps<typeof Item>, "asChild"> & {
  component?: ElementType;
  href?: string;
  leadingIcon?: ReactNode;
  download?: string;
  target?: string;
  rel?: string;
  selected?: boolean;
};
export function MenuItem({
  component: Component,
  href,
  leadingIcon,
  selected,
  className,
  children,
  onSelect,
  ...props
}: MenuItemProps) {
  const label = leadingIcon ? (
    <>
      <span aria-hidden="true" className="flex shrink-0 text-fg-muted">
        {leadingIcon}
      </span>
      {children}
    </>
  ) : (
    children
  );
  const content = Component ? <Component href={href}>{label}</Component> : label;
  return (
    <Item
      data-menu-item
      {...props}
      asChild={Boolean(Component)}
      className={cn(styles.item, leadingIcon && "gap-2", className)}
      data-selected={selected || undefined}
      onSelect={(event) => {
        event.preventDefault();
        onSelect?.(event);
      }}
    >
      {content}
    </Item>
  );
}
