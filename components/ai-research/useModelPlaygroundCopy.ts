import type { ModelPlaygroundCopy } from "@/lib/model-playground/composer-copy";
import { useTranslations } from "next-intl";

/** An account that cannot send provider requests sees the activation copy where Run is blocked. */
export function useModelPlaygroundCopy(copy: ModelPlaygroundCopy, activationRequired = false) {
  const t = useTranslations("projectAiResearch");
  return {
    ...copy,
    addModel: t("modelPlayground.addModel"),
    estimate: t("modelPlayground.costEstimate"),
    limits: t("modelPlayground.compareLimit"),
    lead: t("modelPlayground.lead"),
    fundingCredits: t("modelPlayground.fundingCredits"),
    fundingOwnKey: t("modelPlayground.fundingOwnKey"),
    spendNotice: t("modelPlayground.spendNotice"),
    prompt: t("modelPlayground.promptLabel"),
    promptRequired: t("modelPlayground.promptRequired"),
    settings: t("modelPlayground.settingsTitle"),
    language: t("responseLanguage"),
    webSearch: t("webSearchLabel"),
    remove: t("modelPlayground.remove"),
    run: t("modelPlayground.run"),
    readOnly: activationRequired ? t("activationRequired") : copy.readOnly,
  };
}
