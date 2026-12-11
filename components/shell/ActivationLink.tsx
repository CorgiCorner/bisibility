"use client";

import { Button, type ButtonSize } from "@/components/ui/Button";
import { createContext, type ReactNode, useContext, useMemo } from "react";

/** Where an account that cannot send requests can activate, with its visible label. */
export type ActivationLinkValue = Readonly<{
  href: string;
  label: string;
  freeCheckHref?: string | null;
}>;

const ActivationLinkContext = createContext<ActivationLinkValue | null>(null);

/** The shell provides the link only when the deployment has an activation surface. */
export function ActivationLinkProvider({
  freeCheckHref = null,
  href,
  label,
  children,
}: Readonly<{
  freeCheckHref?: string | null;
  href: string | null;
  label: string;
  children: ReactNode;
}>) {
  const value = useMemo(
    () => (href ? { href, label, ...(freeCheckHref ? { freeCheckHref } : {}) } : null),
    [freeCheckHref, href, label],
  );
  return <ActivationLinkContext.Provider value={value}>{children}</ActivationLinkContext.Provider>;
}

export function useActivationLink(): ActivationLinkValue | null {
  return useContext(ActivationLinkContext);
}

/**
 * Shown beside an activation_required refusal so the message leads somewhere. Builds without an
 * activation surface render nothing, and the refusal copy stays as it is.
 */
export function ActivationAction({
  size = "sm",
  variant = "secondary",
}: Readonly<{ size?: ButtonSize; variant?: "primary" | "secondary" }>) {
  const link = useActivationLink();
  if (!link) return null;
  return (
    <Button href={link.href} size={size} variant={variant} data-testid="activation-action">
      {link.label}
    </Button>
  );
}

/** A refusal message with the activation action under it, where the shell provides one. */
export function ActivationRefusal({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="flex flex-col items-start gap-2">
      <span>{children}</span>
      <ActivationAction />
    </span>
  );
}

/** A read-only status line; when activation would lift it, the activation action follows. */
export function ActivationNotice({
  activation = false,
  children,
}: Readonly<{ activation?: boolean; children: ReactNode }>) {
  const text = (
    <p className="m-0 min-w-0 flex-1 text-ui-body text-fg-muted" role="status">
      {children}
    </p>
  );
  if (!activation) return text;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {text}
      <ActivationAction />
    </div>
  );
}
