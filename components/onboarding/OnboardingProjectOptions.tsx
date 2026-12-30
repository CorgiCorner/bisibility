"use client";

import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import { feedbackClass } from "@/components/onboarding/onboarding-form-utils";
import { Button } from "@/components/ui/Button";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { Tooltip } from "@/components/ui/Tooltip";
import { createCloudImportWorkspace } from "@/lib/capacity/client-actions";
import { presentActionError } from "@/lib/ui/action-error";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { DotsThreeIcon as DotsThree } from "@phosphor-icons/react/dist/csr/DotsThree";
import { FolderOpenIcon } from "@phosphor-icons/react/dist/csr/FolderOpen";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type KeyboardEvent as ReactKeyboardEvent, useId, useState, useTransition } from "react";
import type { OnboardingWizardActions } from "./onboarding-wizard-actions";

function resolvedBrowserTimezone(): string {
  try {
    // Timezone detection only - not date-order formatting.
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  } catch {
    return "UTC";
  }
}

function MenuOptionContent({
  description,
  title,
}: Readonly<{ description: string; title: string }>) {
  return (
    <div className="grid gap-0.5 text-left whitespace-normal">
      <span className="font-medium text-fg">{title}</span>
      <span className="text-xs leading-snug text-fg-muted">{description}</span>
    </div>
  );
}

export function OnboardingProjectOptions({
  action,
  inline = false,
}: Readonly<{
  action: OnboardingWizardActions["installSampleDataAction"];
  inline?: boolean;
}>) {
  const t = useTranslations("onboarding.projectOptions");
  const sharedErrors = useSharedErrorMessages();
  const router = useRouter();
  const menuId = useId();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"sample" | "restore" | null>(null);
  const [pending, startTransition] = useTransition();
  const open = Boolean(anchor);

  function closeMenu() {
    setAnchor(null);
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    setAnchor(event.currentTarget);
  }

  function handleLoadSample() {
    if (!action) return;
    closeMenu();
    setError(null);
    setPendingAction("sample");
    startTransition(async () => {
      try {
        const { destination } = await action();
        router.push(destination);
        router.refresh();
      } catch (cause) {
        setError(presentActionError(cause, sharedErrors));
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleRestoreProject() {
    closeMenu();
    setError(null);
    setPendingAction("restore");
    startTransition(async () => {
      try {
        const destination = await createCloudImportWorkspace(resolvedBrowserTimezone());
        router.push(destination, { scroll: true });
      } catch (cause) {
        setError(presentActionError(cause, sharedErrors, t("importError")));
      } finally {
        setPendingAction(null);
      }
    });
  }

  if (inline) {
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-1 sm:justify-start">
        {action ? (
          <Tooltip content={t("sampleHelp")} placement="top" semantics="description">
            <Button
              disabled={pending}
              loading={pendingAction === "sample"}
              onClick={handleLoadSample}
              size="input"
              startIcon={<FolderOpenIcon weight="regular" aria-hidden size={16} />}
              variant="ghost"
            >
              {t("sampleProject")}
            </Button>
          </Tooltip>
        ) : null}
        <Tooltip content={t("restoreProjectTooltip")} placement="top" semantics="description">
          <Button
            disabled={pending}
            loading={pendingAction === "restore"}
            loadingLabel={t("openingImport")}
            onClick={handleRestoreProject}
            size="input"
            startIcon={<ArrowCounterClockwiseIcon weight="regular" aria-hidden size={16} />}
            variant="ghost"
          >
            {t("restoreProject")}
          </Button>
        </Tooltip>
        {error ? (
          <p className={`m-0 mt-1 ${feedbackClass} text-red-text`} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-start">
      <Button
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        loading={pending}
        loadingLabel={
          pendingAction === "restore" ? t("openingImport") : `${t("sampleProject")}\u2026`
        }
        onClick={(event) => {
          setAnchor((current) => (current ? null : event.currentTarget));
        }}
        onKeyDown={handleTriggerKeyDown}
        size="lg"
        type="button"
        variant="secondary"
      >
        <DotsThree aria-hidden size={18} weight="regular" />
        <span>{t("moreOptions")}</span>
      </Button>
      <Menu
        align="start"
        anchorEl={anchor}
        contentProps={{ className: "w-[300px] max-w-[calc(100vw-2rem)] p-1.5" }}
        id={menuId}
        onClose={closeMenu}
        open={open}
        side="top"
        sideOffset={6}
      >
        {action ? (
          <MenuItem className="items-start py-2" disabled={pending} onSelect={handleLoadSample}>
            <MenuOptionContent description={t("sampleHelp")} title={t("sampleProject")} />
          </MenuItem>
        ) : null}
        <MenuItem className="items-start py-2" disabled={pending} onSelect={handleRestoreProject}>
          <MenuOptionContent description={t("restoreProjectTooltip")} title={t("restoreProject")} />
        </MenuItem>
      </Menu>
      {error ? (
        <p className={`m-0 mt-1 ${feedbackClass} text-red-text`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
