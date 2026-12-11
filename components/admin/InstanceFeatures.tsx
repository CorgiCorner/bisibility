"use client";

import { Switch } from "@/components/ui/Switch";
import {
  setDomainVerificationEnabled,
  setProjectSeoChallengeEnabled,
} from "@/lib/actions/instance-features";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

export function InstanceFeatures({
  enabled,
  domainVerificationEnabled = false,
  editable,
}: Readonly<{ enabled: boolean; domainVerificationEnabled?: boolean; editable: boolean }>) {
  const t = useTranslations("instanceAdmin.features");
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<"saved" | "failed" | null>(null);
  const [challengeOn, setChallengeOn] = useState(enabled);
  const [domainVerificationOn, setDomainVerificationOn] = useState(domainVerificationEnabled);

  function changeChallenge(value: boolean) {
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await setProjectSeoChallengeEnabled(value);
        if (result.ok) setChallengeOn(value);
        setStatus(result.ok ? "saved" : "failed");
      } catch {
        setStatus("failed");
      }
    });
  }

  function changeDomainVerification(value: boolean) {
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await setDomainVerificationEnabled(value);
        if (result.ok) setDomainVerificationOn(value);
        setStatus(result.ok ? "saved" : "failed");
      } catch {
        setStatus("failed");
      }
    });
  }

  return (
    <section
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      data-testid="instance-features"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <h2 className="m-0 text-sm font-semibold text-fg">{t("title")}</h2>
        {pending || status ? (
          <p
            className={`m-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              status === "failed"
                ? "border-red-text/30 bg-red-text/10 text-red-text"
                : status === "saved"
                  ? "border-green-text/25 bg-green-text/10 text-green-text"
                  : "border-border bg-bg-subtle text-fg-muted"
            }`}
            role={status === "failed" ? "alert" : "status"}
          >
            {pending ? t("saving") : status === "saved" ? t("saved") : t("failed")}
          </p>
        ) : null}
      </header>
      <div className="divide-y divide-border">
        <div className="px-5 py-4 transition-colors hover:bg-bg-subtle/40">
          <Switch
            checked={challengeOn}
            className="w-full border-0 p-0"
            description={t("challengeDescription")}
            disabled={pending || !editable}
            label={t("challenge")}
            onChange={(event) => changeChallenge(event.currentTarget.checked)}
          />
        </div>
        <div className="px-5 py-4 transition-colors hover:bg-bg-subtle/40">
          <Switch
            checked={domainVerificationOn}
            className="w-full border-0 p-0"
            description={t("domainVerificationDescription")}
            disabled={pending || !editable}
            label={t("domainVerification")}
            onChange={(event) => changeDomainVerification(event.currentTarget.checked)}
          />
        </div>
      </div>
    </section>
  );
}
