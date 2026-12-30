"use client";

import { checkProjectDomainVerification } from "@/lib/actions/domain-verification";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { DOMAIN_CONNECT_CHECK_DELAYS_MS, takeDomainConnectReturn } from "./domain-connect-return";

type Verification = Awaited<ReturnType<typeof checkProjectDomainVerification>>;
export type DomainConnectReturnMessage =
  "domainConnectReturnedChecking" | "domainConnectPending" | "domainConnectCancelled" | "error";

/** After a return from the DNS provider, checks the new record until it is visible. */
export function useDomainConnectReturn({
  enabled,
  onChecked,
  onMessage,
  onVerified,
  projectId,
}: Readonly<{
  enabled: boolean;
  onChecked: (verification: Verification) => void;
  onMessage: (message: DomainConnectReturnMessage | null) => void;
  onVerified: () => void;
  projectId: string;
}>) {
  const [returned, setReturned] = useState(false);
  const [checking, setChecking] = useState(false);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const reportChecked = useEffectEvent(onChecked);
  const reportMessage = useEffectEvent(onMessage);
  const reportVerified = useEffectEvent(onVerified);

  useEffect(() => {
    if (!enabled) return;
    const outcome = takeDomainConnectReturn();
    if (!outcome) return;
    reportMessage(
      outcome === "applied" ? "domainConnectReturnedChecking" : "domainConnectCancelled",
    );
    setChecking(outcome === "applied");
    setReturned(true);
  }, [enabled]);

  // The return lands at the top of the page, while the card can be far below it.
  useEffect(() => {
    if (returned) messageRef.current?.scrollIntoView?.({ block: "center" });
  }, [returned]);

  useEffect(() => {
    if (!checking) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const checkUntilVisible = async () => {
      try {
        for (const delay of DOMAIN_CONNECT_CHECK_DELAYS_MS) {
          await new Promise<void>((resolve) => {
            timer = setTimeout(resolve, delay);
          });
          if (!active) return;
          const next = await checkProjectDomainVerification({ projectId });
          if (!active) return;
          reportChecked(next);
          if (next?.verified_at) {
            reportMessage(null);
            setChecking(false);
            reportVerified();
            return;
          }
        }
        reportMessage("domainConnectPending");
      } catch {
        if (active) reportMessage("error");
      }
      if (active) setChecking(false);
    };
    void checkUntilVisible();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [checking, projectId]);

  return { checking, messageRef };
}
