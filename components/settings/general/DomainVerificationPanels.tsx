"use client";

import { Button } from "@/components/ui/Button";
import { SectionTitle } from "@/components/ui/SectionTitle";
import {
  CLOUDFLARE_DNS_RECORDS_URL,
  DNS_TXT_RECORD_NAME,
} from "@/lib/domain-verification/dns-provider";
import type { verificationResource } from "@/lib/domain-verification/service";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { useTranslations } from "next-intl";

type Verification = ReturnType<typeof verificationResource>;

export type DomainVerificationConnectInfo = {
  providerDisplayName: string;
  providerId: string;
  ready: boolean;
};

type PanelsProps = {
  canEdit: boolean;
  dcPending: boolean;
  domainConnect: DomainVerificationConnectInfo | null;
  gscInstallHref?: string | null;
  isVerified?: boolean;
  onCopy: (value: string) => void;
  onDomainConnect: () => void;
  pending: boolean;
  providersHref?: string;
  showCloudflareSetup: boolean;
  showDomainConnect: boolean;
  verification: Verification;
};

export function DomainVerificationStatusBadge({
  isVerified,
  label,
}: Readonly<{ isVerified: boolean; label: string }>) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-bg-sunken px-2.5 py-0.5 text-xs font-medium ${
        isVerified ? "text-green-text" : "text-fg-muted"
      }`}
      role="status"
    >
      <span
        aria-hidden
        className={`size-1.5 shrink-0 rounded-full ${isVerified ? "bg-green-text" : "bg-fg-muted"}`}
      />
      <span>{label}</span>
    </span>
  );
}

export function DomainVerificationHeader({
  badge,
  defaultDescription,
  defaultTitle,
  embedded,
  headerDescription,
  headerTitle,
}: Readonly<{
  badge: React.ReactNode;
  defaultDescription: string;
  defaultTitle: string;
  embedded: boolean;
  headerDescription?: string;
  headerTitle?: string;
}>) {
  if (embedded) {
    if (!headerTitle) return <div className="flex justify-end">{badge}</div>;
    return (
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h3 className="m-0 text-sm font-semibold text-fg">{headerTitle}</h3>
          {headerDescription ? (
            <p className="m-0 text-xs text-fg-muted">{headerDescription}</p>
          ) : null}
        </div>
        {badge}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <SectionTitle>{defaultTitle}</SectionTitle>
        <p className="m-0 mt-1 text-[12.5px] leading-[1.55] text-fg-muted">{defaultDescription}</p>
      </div>
      {badge}
    </div>
  );
}

export function DomainVerificationPanels({
  canEdit,
  dcPending,
  domainConnect,
  gscInstallHref,
  isVerified = false,
  onCopy,
  onDomainConnect,
  pending,
  providersHref,
  showCloudflareSetup,
  showDomainConnect,
  verification,
}: Readonly<PanelsProps>) {
  const t = useTranslations("projectSettingsGeneral.domainVerification");
  const searchConsoleHref = gscInstallHref ?? providersHref ?? null;

  return (
    <>
      {showDomainConnect && domainConnect && (
        <div
          className="grid gap-2.5 rounded-control border border-border bg-bg-subtle p-3 text-sm"
          data-domain-connect={domainConnect.providerId}
        >
          <p className="m-0 text-xs text-fg-muted">
            {t("domainConnectHint", { provider: domainConnect.providerDisplayName })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!canEdit || pending || dcPending}
              onClick={onDomainConnect}
              size="sm"
              variant="secondary"
            >
              {dcPending
                ? t("domainConnectConnecting", { provider: domainConnect.providerDisplayName })
                : t("domainConnectButton", { provider: domainConnect.providerDisplayName })}
            </Button>
          </div>
        </div>
      )}
      {verification?.method === "dns_txt" && (
        <dl className="grid min-w-0 gap-3 rounded-control border border-border bg-bg-sunken/60 p-3 text-sm">
          <div>
            <dt className="text-xs font-medium text-fg-muted">{t("recordHost")}</dt>
            <dd className="m-0 mt-1 flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-[13px] font-medium text-fg">
                {DNS_TXT_RECORD_NAME}
              </code>
              <Button size="xs" variant="outline" onClick={() => onCopy(DNS_TXT_RECORD_NAME)}>
                {t("copyName", { name: DNS_TXT_RECORD_NAME })}
              </Button>
            </dd>
            <p className="m-0 mt-1 text-[11.5px] text-fg-muted">
              {t("recordFullHost")}:{" "}
              <code className="break-all font-mono text-fg-muted">{verification.dns_host}</code>
            </p>
          </div>
          <div className="border-t border-border/70 pt-2.5">
            <dt className="text-xs font-medium text-fg-muted">{t("recordValue")}</dt>
            <dd className="m-0 mt-1">
              <code className="break-all font-mono text-xs text-fg">{verification.dns_value}</code>
            </dd>
            <div className="mt-2">
              <Button size="xs" variant="outline" onClick={() => onCopy(verification.dns_value)}>
                {t("copy")}
              </Button>
            </div>
          </div>
        </dl>
      )}
      {showCloudflareSetup && (
        <div
          className="grid gap-2.5 rounded-control border border-border bg-bg-subtle p-3 text-sm"
          data-dns-provider="cloudflare"
        >
          <div className="grid gap-1">
            <p className="m-0 font-medium text-fg">{t("cloudflareTitle")}</p>
            <p className="m-0 text-xs text-fg-muted">{t("cloudflareDescription")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              endIcon={<ArrowUpRight aria-hidden size={14} weight="regular" />}
              href={CLOUDFLARE_DNS_RECORDS_URL}
              rel="noopener noreferrer"
              size="sm"
              target="_blank"
              variant="outline"
            >
              {t("cloudflareOpen")}
            </Button>
          </div>
        </div>
      )}
      {!isVerified && verification?.method === "search_console" && (
        <div
          className="grid gap-2.5 rounded-control border border-border bg-bg-subtle p-3 text-sm"
          data-search-console-setup=""
        >
          <p className="m-0 text-xs text-fg-muted">{t("searchConsoleHint")}</p>
          {searchConsoleHref ? (
            <div className="flex flex-wrap gap-2">
              <Button href={searchConsoleHref} size="sm" variant="secondary">
                {t("searchConsoleConnect")}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
