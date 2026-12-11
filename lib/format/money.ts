const USD_FORMAT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats USD cents as `$N.NN` with the dollar sign first, no space, and two decimals
 * (including `.00`) regardless of UI locale.
 */
export function formatUsdCents(cents: number): string {
  if (cents < 0) {
    return `-${formatUsdCents(-cents)}`;
  }
  return USD_FORMAT.format(cents / 100);
}

export const formatMoneyCents = formatUsdCents;
