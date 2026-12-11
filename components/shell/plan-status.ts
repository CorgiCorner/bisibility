/** Serializable Cloud plan badge. Self-hosted builds pass nothing. */
export type PlanStatus =
  | { readonly kind: "solo" | "pro" | "agency" | "founder" }
  | { readonly kind: "trial"; readonly days: number }
  /** A Free badge can link to activation when setup is saved and requests are paused. */
  | { readonly kind: "free"; readonly href: string | null; readonly freeCheckHref?: string | null };
