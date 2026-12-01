"use client";

import { MeasurementCard } from "@/components/usagekit/measurement-card";
import { centsToCreditMillis, formatCreditBalance } from "@/lib/format/credit-count";
import type { ProviderAllocationRow } from "@usagekit/views";
import { useLocale, useTranslations } from "next-intl";

/** Wallet figures stay separate from provider-account evidence and the chosen monthly cap. */
export function ProviderWalletEvidence({ row }: { row: ProviderAllocationRow | undefined }) {
  const t = useTranslations("projectIntegrations.providerManagement");
  const meter = useTranslations("projectSettingsUsage.meter");
  const locale = useLocale();
  const available = row?.available;
  if (
    row?.fundingSource !== "platform" ||
    row.unit !== "customer_cents" ||
    !available ||
    available === "unavailable" ||
    available.certainty !== "measured" ||
    available.unit !== row.unit
  )
    return null;

  return (
    <MeasurementCard
      hideMeasured
      title={t("availableBalance")}
      description={t("creditWallet")}
      value={available}
      formatFigure={(value) => formatCreditBalance(centsToCreditMillis(value.text), locale)}
      formatUnit={() => ""}
      labels={{
        measured: meter("certaintyValue.measured"),
        estimated: meter("certaintyValue.estimated"),
        unknown: meter("unknown"),
        unavailable: meter("unknown"),
      }}
    />
  );
}
