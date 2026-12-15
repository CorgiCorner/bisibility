"use client";

import { ActionPaymentPrice } from "@/components/action-payment/ActionPaymentPrice";
import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import type { ActionPaymentReceipt } from "@/lib/action-payment/contract";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useTranslations } from "next-intl";

export function DomainOverviewRefreshPrice({
  action,
  input,
}: Readonly<{
  action: (input: unknown) => Promise<unknown>;
  input: Record<string, unknown> | null;
}>) {
  const t = useTranslations("projectDomainOverview.workspace.ui");
  return <ActionPaymentPrice action={action} cachedLabel={t("freeCached")} input={input} />;
}

export function DomainOverviewChargeDetails({
  historyPayment,
  originalPayment,
  payment,
  readOnly,
  tablePayments,
}: Readonly<{
  historyPayment?: ActionPaymentReceipt;
  originalPayment?: ActionPaymentReceipt;
  payment?: ActionPaymentReceipt;
  readOnly: boolean;
  tablePayments?: Partial<Record<"keywords" | "pages", ActionPaymentReceipt>>;
}>) {
  const t = useTranslations("projectDomainOverview.workspace.ui");
  const showOriginal =
    !readOnly && originalPayment && originalPayment.actionId !== payment?.actionId;
  const hasAnyCharge = Boolean(
    (readOnly ? (originalPayment ?? payment) : payment) ||
      showOriginal ||
      historyPayment ||
      tablePayments?.keywords ||
      tablePayments?.pages,
  );
  if (!hasAnyCharge) return null;
  return (
    <details className="group rounded-control border border-border/80 bg-bg-elev/60 px-3 py-1.5 text-[12px] text-fg-muted">
      <summary className="cursor-pointer select-none list-none font-medium text-fg-muted hover:text-fg">
        <span className="inline-flex items-center gap-1.5">
          <CaretDown
            aria-hidden
            className="-rotate-90 transition-transform group-open:rotate-0"
            size={11}
            weight="regular"
          />
          {t("costDetails")}
        </span>
      </summary>
      <div className="mt-1.5 grid gap-1 border-t border-border/60 pt-1.5">
        {readOnly ? (
          <PaymentChargeLine original payment={originalPayment ?? payment} />
        ) : (
          <PaymentChargeLine payment={payment} />
        )}
        {showOriginal ? <PaymentChargeLine original payment={originalPayment} /> : null}
        {historyPayment ? <PaymentChargeLine payment={historyPayment} /> : null}
        {tablePayments?.keywords ? <PaymentChargeLine payment={tablePayments.keywords} /> : null}
        {tablePayments?.pages ? <PaymentChargeLine payment={tablePayments.pages} /> : null}
      </div>
    </details>
  );
}

export function buildDomainOverviewResultActionProps(input: {
  analyzeAction: (payload: unknown) => Promise<unknown>;
  canRun: boolean;
  historyQuoteInput: Record<string, unknown> | null;
  loadHistory: () => Promise<unknown>;
  loadHistoryAction: (payload: unknown) => Promise<unknown>;
  loadKeywordsPageAction: (payload: unknown) => Promise<unknown>;
  loadMore: (table: "keywords" | "pages") => Promise<unknown>;
  loadPagesPageAction: (payload: unknown) => Promise<unknown>;
  onRefresh: () => void;
  tableQuoteInputs: {
    keywords: Record<string, unknown> | null;
    pages: Record<string, unknown> | null;
  } | null;
}) {
  return {
    onLoadHistory: input.canRun ? () => void input.loadHistory() : undefined,
    onLoadMoreKeywords: input.canRun ? () => void input.loadMore("keywords") : undefined,
    onLoadMorePages: input.canRun ? () => void input.loadMore("pages") : undefined,
    onRefresh: input.canRun ? input.onRefresh : undefined,
    paymentActions: {
      analyze: input.analyzeAction,
      history: input.loadHistoryAction,
      keywords: input.loadKeywordsPageAction,
      pages: input.loadPagesPageAction,
    },
    paymentInputs: {
      history: input.historyQuoteInput,
      keywords: input.tableQuoteInputs?.keywords ?? null,
      pages: input.tableQuoteInputs?.pages ?? null,
    },
  };
}
