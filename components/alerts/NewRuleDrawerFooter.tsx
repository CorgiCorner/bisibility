"use client";

import { ProjectReadOnlyTooltip } from "@/components/shell/ProjectWriteModeNotices";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/ui/cn";
import { BellRingingIcon as BellRinging } from "@phosphor-icons/react/dist/csr/BellRinging";
import { useTranslations } from "next-intl";

type NewRuleDrawerFooterProps = {
  inputSized?: boolean;
  isEdit: boolean;
  isSubmitting: boolean;
  onSubmitWithEnabled: (enabled: boolean) => void;
  readOnly: boolean;
};

export function NewRuleDrawerFooter({
  inputSized,
  isEdit,
  isSubmitting,
  onSubmitWithEnabled,
  readOnly,
}: Readonly<NewRuleDrawerFooterProps>) {
  const t = useTranslations("projectAlerts.drawer");

  return (
    <div
      className={cn(
        "flex items-center gap-2.5",
        inputSized && "justify-end max-sm:flex-col max-sm:items-stretch",
      )}
    >
      <ProjectReadOnlyTooltip className={inputSized ? "max-sm:self-start" : undefined}>
        <Button
          className="shrink-0 whitespace-nowrap"
          disabled={readOnly || isSubmitting}
          onClick={() => onSubmitWithEnabled(false)}
          size={inputSized ? "input" : "md"}
          type="button"
          variant="secondary"
        >
          {isEdit ? t("savePaused") : t("createPaused")}
        </Button>
      </ProjectReadOnlyTooltip>
      <ProjectReadOnlyTooltip className={inputSized ? "inline-flex" : "inline-flex flex-1"}>
        <Button
          className={inputSized ? "whitespace-nowrap max-sm:w-full" : "flex-1"}
          disabled={readOnly || isSubmitting}
          onClick={() => onSubmitWithEnabled(true)}
          size={inputSized ? "input" : "md"}
          startIcon={<BellRinging aria-hidden size={14} weight="regular" />}
          type="button"
        >
          {isEdit ? t("saveAndEnable") : t("createRule")}
        </Button>
      </ProjectReadOnlyTooltip>
    </div>
  );
}
