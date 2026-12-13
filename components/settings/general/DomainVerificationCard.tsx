"use client";
import {
  DomainVerificationHeader,
  DomainVerificationPanels,
  DomainVerificationStatusBadge,
} from "@/components/settings/general/DomainVerificationPanels";
import { settingsCardNaturalFrameClassName } from "@/components/settings/shell/settings-layout";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  checkProjectDomainVerification,
  detectProjectDnsProvider,
  detectProjectDomainConnect,
  startProjectDomainConnect,
  startProjectDomainVerification,
} from "@/lib/actions/domain-verification";
import type { DnsProvider } from "@/lib/domain-verification/dns-provider";
import type { verificationResource } from "@/lib/domain-verification/service";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

type Verification = ReturnType<typeof verificationResource>;
type DomainConnectInfo = NonNullable<Awaited<ReturnType<typeof detectProjectDomainConnect>>>;
type Props = {
  projectId: string;
  initial: Verification;
  canEdit: boolean;
  domainConnectReturnPath?: string;
  embedded?: boolean;
  gscInstallHref?: string | null;
  headerTitle?: string;
  headerDescription?: string;
  hideSearchConsoleButton?: boolean;
  onVerified?: () => void;
  onNavigate?: (url: string) => void;
  providersHref?: string;
  reassuranceNote?: string;
  returnTo?: string;
};
export function DomainVerificationCard({
  projectId,
  initial,
  canEdit,
  domainConnectReturnPath,
  embedded = false,
  gscInstallHref,
  headerTitle,
  headerDescription,
  hideSearchConsoleButton = false,
  onVerified,
  onNavigate,
  providersHref,
  reassuranceNote,
  returnTo,
}: Props) {
  const t = useTranslations("projectSettingsGeneral.domainVerification");
  const router = useRouter();
  const [verification, setVerification] = useState(initial);
  useEffect(() => {
    setVerification(initial);
  }, [initial]);
  const [dnsProvider, setDnsProvider] = useState<DnsProvider | null>(null);
  const [domainConnect, setDomainConnect] = useState<DomainConnectInfo | null>(null);
  const [message, setMessage] = useState<"error" | "copied" | "notFound" | "returning" | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const [dcPending, setDcPending] = useState(false);
  const checkedReturnRef = useRef(false);
  const isVerified = Boolean(verification?.verified_at);

  const finishVerified = useCallback(() => {
    onVerified?.();
    if (returnTo) router.push(returnTo);
    router.refresh();
  }, [onVerified, returnTo, router]);

  useEffect(() => {
    if (!canEdit || isVerified) return;
    let active = true;
    if (typeof detectProjectDnsProvider === "function") {
      void detectProjectDnsProvider({ projectId })
        .then((provider) => {
          if (active) setDnsProvider(provider ?? null);
        })
        .catch(() => {
          if (active) setDnsProvider(null);
        });
    }
    if (typeof detectProjectDomainConnect === "function") {
      void detectProjectDomainConnect({ projectId })
        .then((info) => {
          if (active) setDomainConnect(info ?? null);
        })
        .catch(() => {
          if (active) setDomainConnect(null);
        });
    }
    return () => {
      active = false;
    };
  }, [canEdit, isVerified, projectId]);

  useEffect(() => {
    if (!canEdit || isVerified || checkedReturnRef.current) return;
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("domainConnect") !== "returned") return;

    checkedReturnRef.current = true;
    url.searchParams.delete("domainConnect");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);

    setMessage("returning");
    startTransition(async () => {
      try {
        const next = await checkProjectDomainVerification({ projectId });
        setVerification(next);
        setMessage(null);
        if (next?.verified_at) {
          finishVerified();
        }
      } catch {
        setMessage("error");
      }
    });
  }, [canEdit, finishVerified, isVerified, projectId]);

  function run(method?: "dns_txt" | "search_console") {
    startTransition(async () => {
      setMessage(null);
      try {
        if (method === "search_console") {
          const started = await startProjectDomainVerification({ projectId, method });
          const checked = await checkProjectDomainVerification({ projectId });
          const next = checked ?? started;
          setVerification(next);
          if (next?.verified_at) {
            finishVerified();
            return;
          }
          if (gscInstallHref) {
            if (onNavigate) onNavigate(gscInstallHref);
            else window.location.assign(gscInstallHref);
            return;
          }
          setMessage("notFound");
          return;
        }
        const next = method
          ? await startProjectDomainVerification({ projectId, method })
          : await checkProjectDomainVerification({ projectId });
        setVerification(next);
        if (next?.verified_at) {
          finishVerified();
        } else if (!method) {
          setMessage(
            next?.last_check_result === "timeout" || next?.last_check_result === "unavailable"
              ? "error"
              : "notFound",
          );
        }
      } catch {
        setMessage("error");
      }
    });
  }
  async function handleDomainConnect() {
    if (typeof startProjectDomainConnect !== "function") return;
    setMessage(null);
    setDcPending(true);
    try {
      const returnPath =
        domainConnectReturnPath ??
        (typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : undefined);
      const result = await startProjectDomainConnect({ projectId, returnPath });
      if (result.verification) {
        setVerification(result.verification);
      }
      if (result.ok) {
        if (onNavigate) {
          onNavigate(result.applyUrl);
        } else {
          window.location.assign(result.applyUrl);
        }
        return;
      }
      setDomainConnect((prev) => (prev ? { ...prev, ready: false } : prev));
      setMessage("error");
    } catch {
      setMessage("error");
    } finally {
      setDcPending(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("copied");
    } catch {
      setMessage("error");
    }
  }
  const showDomainConnect = !isVerified && Boolean(domainConnect?.ready);
  const showCloudflareSetup =
    !isVerified &&
    !domainConnect?.ready &&
    dnsProvider === "cloudflare" &&
    verification?.method === "dns_txt";

  const statusBadge = (
    <DomainVerificationStatusBadge
      isVerified={isVerified}
      label={
        verification?.verified_at
          ? t(verification.method === "dns_txt" ? "verifiedDns" : "verifiedSearch")
          : t("unverified")
      }
    />
  );

  const content = (
    <>
      <DomainVerificationHeader
        badge={statusBadge}
        defaultDescription={t("description")}
        defaultTitle={t("title")}
        embedded={embedded}
        headerDescription={headerDescription}
        headerTitle={headerTitle}
      />
      <DomainVerificationPanels
        canEdit={canEdit}
        dcPending={dcPending}
        domainConnect={domainConnect}
        gscInstallHref={gscInstallHref}
        isVerified={isVerified}
        onCopy={(value) => void copy(value)}
        onDomainConnect={() => void handleDomainConnect()}
        pending={pending}
        providersHref={providersHref}
        showCloudflareSetup={showCloudflareSetup}
        showDomainConnect={showDomainConnect}
        verification={verification}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!canEdit || pending}
          onClick={() => run("dns_txt")}
        >
          {t("startDns")}
        </Button>
        {hideSearchConsoleButton ? null : (
          <Button
            size="sm"
            variant="outline"
            disabled={!canEdit || pending}
            onClick={() => run("search_console")}
          >
            {t("startSearch")}
          </Button>
        )}
        {verification && (
          <Button
            size="sm"
            variant="secondary"
            disabled={!canEdit || pending}
            onClick={() => run()}
          >
            {t("check")}
          </Button>
        )}
      </div>
      {reassuranceNote && !isVerified ? (
        <p className="m-0 text-xs text-fg-muted">{reassuranceNote}</p>
      ) : null}
      {message && (
        <p role="status" className="text-sm text-fg-muted">
          {message === "returning" ? t("domainConnectReturnedChecking") : t(message)}
        </p>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="grid gap-3" data-domain-verification="">
        {content}
      </div>
    );
  }

  return (
    <Card
      className={`${settingsCardNaturalFrameClassName} grid gap-4`}
      data-domain-verification=""
      size="lg"
    >
      {content}
    </Card>
  );
}
