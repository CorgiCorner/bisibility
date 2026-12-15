"use client";

import { useFirstCheckVerifySlot } from "@/components/onboarding/first-check-offer-context";
import { Button } from "@/components/ui/Button";
import { CheckCircleIcon as CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

type StepVerifyDomainProps = {
  analyticsNotice?: ReactNode;
  analyticsOption?: ReactNode;
  domainVerified: boolean;
  onSwitchToOwnKey: () => void;
};

export function StepVerifyDomain({
  analyticsNotice,
  analyticsOption,
  domainVerified,
  onSwitchToOwnKey,
}: Readonly<StepVerifyDomainProps>) {
  const t = useTranslations("onboarding.verifyDomain");
  const verifySlot = useFirstCheckVerifySlot();

  return (
    <div className="grid gap-5" data-testid="onboarding-verify-domain-step">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 text-lg font-semibold tracking-[-0.4px]">{t("title")}</h2>
          <span className="rounded-full border border-border bg-bg-inset px-2 py-0.5 text-[11px] font-medium text-fg-muted">
            {t("optionalBadge")}
          </span>
        </div>
        <span className="inline-flex w-fit items-center rounded-full border border-accent/25 bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-text">
          {t("freeCheckBadge")}
        </span>
        <p className="m-0 text-[13px] leading-relaxed text-fg-muted">{t("description")}</p>
      </div>

      {domainVerified ? (
        <div
          className="flex items-start gap-2.5 rounded-card border border-border bg-bg-subtle p-4 text-sm text-fg"
          data-testid="onboarding-verify-domain-verified"
          role="status"
        >
          <CheckCircle
            aria-hidden
            className="mt-0.5 shrink-0 text-green-text"
            size={18}
            weight="regular"
          />
          <p className="m-0 leading-relaxed">{t("verifiedBanner")}</p>
        </div>
      ) : null}

      <div className="grid gap-4">
        {analyticsOption ? (
          <div className="grid gap-2">
            {analyticsNotice}
            {analyticsOption}
          </div>
        ) : null}

        {verifySlot ? (
          <div className="grid gap-3 rounded-card border border-border p-4">{verifySlot}</div>
        ) : !domainVerified ? (
          <div
            aria-hidden
            className="grid gap-3 rounded-card border border-border p-4"
            data-testid="onboarding-verify-domain-dns-loading"
          >
            <div className="h-4 w-48 motion-safe:animate-pulse rounded-control bg-bg-inset" />
            <div className="h-3 w-72 motion-safe:animate-pulse rounded-control bg-bg-inset" />
            <div className="h-9 w-40 motion-safe:animate-pulse rounded-control bg-bg-inset" />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-fg-muted">
        <span>{t("haveOwnKey")}</span>
        <Button onClick={onSwitchToOwnKey} size="xs" type="button" variant="secondary">
          {t("connectOwnKey")}
        </Button>
      </div>
    </div>
  );
}
