"use client";

import { SettingsCard } from "@/components/settings/shell/SettingsCard";
import { Switch } from "@/components/ui/Switch";
import { useZodForm } from "@/lib/forms/use-zod-form";
import { actionErrorMessage } from "@/lib/ui/action-error";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { z } from "zod";

const alteredResultsSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  restoreAlteredSerpResults: z.boolean(),
});

export type UpdateAlteredResults = (input: {
  projectId: string;
  restoreAlteredSerpResults: boolean;
}) => Promise<{ restoreAlteredSerpResults: boolean }>;

type AlteredResultsCardProps = {
  canEdit: boolean;
  projectId: string;
  restoreAlteredSerpResults: boolean;
  updateAlteredResults?: UpdateAlteredResults;
};

export function AlteredResultsCard({
  canEdit,
  projectId,
  restoreAlteredSerpResults,
  updateAlteredResults,
}: Readonly<AlteredResultsCardProps>) {
  const router = useRouter();
  const t = useTranslations("projectSettingsAdvanced.alteredResults");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useZodForm(alteredResultsSchema, {
    defaultValues: { projectId, restoreAlteredSerpResults },
  });
  const checked = form.watch("restoreAlteredSerpResults");

  async function toggle(next: boolean) {
    if (!canEdit || !updateAlteredResults || saving) return;
    const previous = form.getValues("restoreAlteredSerpResults");
    form.setValue("restoreAlteredSerpResults", next);
    setSaveError(null);
    setSaving(true);
    try {
      const saved = await updateAlteredResults({ projectId, restoreAlteredSerpResults: next });
      form.reset({ projectId, restoreAlteredSerpResults: saved.restoreAlteredSerpResults });
      router.refresh();
    } catch (error: unknown) {
      form.setValue("restoreAlteredSerpResults", previous);
      setSaveError(actionErrorMessage(error, t("saveError")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsCard description={t("help")} showSave={false} title={t("title")}>
      <form onSubmit={(event) => event.preventDefault()}>
        <Switch
          checked={checked}
          disabled={!canEdit || saving}
          label={t("label")}
          onChange={(event) => void toggle(event.currentTarget.checked)}
        />
        {saveError ? (
          <p className="m-0 mt-3 text-[12px] text-red-text" role="alert">
            {saveError}
          </p>
        ) : null}
      </form>
    </SettingsCard>
  );
}
