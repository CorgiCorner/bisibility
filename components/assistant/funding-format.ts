import type { CreditUsageView, FundingOptionView } from "@/lib/assistant/wire";
import { centsToCreditMillis, formatCreditPrice } from "@/lib/format/credit-count";

/** Display an exact customer cents reading as a credit count. */
export function money(locale: string, cents: string) {
  return formatCreditPrice(centsToCreditMillis(cents), locale);
}

/** Credits spent, with the current cap when present. */
export function creditUsageLabel(
  usage: CreditUsageView,
  locale: string,
): { used: string; limit: string | null } {
  return {
    used: money(locale, usage.usedCents),
    limit: usage.limitCents === null ? null : money(locale, usage.limitCents),
  };
}

export type FundingMenuText = (key: string, values?: Record<string, string>) => string;

/** Secondary funding label: monthly credits, a saved key, or the unavailable reason. */
export function fundingMenuSecondary(
  item: FundingOptionView,
  locale: string,
  text: FundingMenuText,
) {
  if (!item.available) return text(`errors.${item.reason ?? "not_configured"}`);
  if (item.mode === "credits" && item.usage) {
    const spent = creditUsageLabel(item.usage, locale);
    return spent.limit
      ? text("creditsUsed", { used: spent.used, limit: spent.limit })
      : text("creditsUsedOpen", { used: spent.used });
  }
  if (!item.credential) return "";
  return text("keyLast4", {
    last4: item.credential.last4,
    status: text(item.credential.status === "active" ? "credentialActive" : "credentialInvalid"),
  });
}
