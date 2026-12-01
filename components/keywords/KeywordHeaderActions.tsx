"use client";

import { ProjectReadOnlyTooltip } from "@/components/shell/ProjectWriteModeNotices";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import type { CostRateInfo } from "@/lib/cost-estimate/project-estimate";
import type { SerpDepth } from "@/lib/serp/constants";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CheckDepthSplitButton } from "./CheckDepthSplitButton";
import { KeywordDataRefresh } from "./KeywordDataRefresh";

type KeywordHeaderActionsProps = {
  canUpdateKeyword: boolean;
  effectiveDepth: SerpDepth;
  onRunCheck: (depth: SerpDepth) => void;
  primaryLabel?: string | ((depth: SerpDepth) => string);
  providerRate?: CostRateInfo;
  runPending: boolean;
  runActive?: boolean;
  showCheck?: boolean;
};

function runCheckActionLabel(
  pending: boolean,
  primaryLabel: string | ((depth: SerpDepth) => string),
  selectedDepth: SerpDepth,
) {
  if (pending) return null;
  if (typeof primaryLabel === "function") return primaryLabel(selectedDepth);
  return primaryLabel;
}

export function KeywordHeaderActions({
  canUpdateKeyword,
  effectiveDepth,
  onRunCheck,
  primaryLabel,
  runPending,
  runActive = false,
  showCheck = true,
}: Readonly<KeywordHeaderActionsProps>) {
  const t = useTranslations("projectRankTracker.keywordDetail.actions");
  const runLabels = useTranslations("projectRankTracker.keywordImport.management.runChecks");
  const [depthSelection, setDepthSelection] = useState(() => ({
    effectiveDepth,
    selectedDepth: effectiveDepth,
  }));
  if (depthSelection.effectiveDepth !== effectiveDepth) {
    setDepthSelection({ effectiveDepth, selectedDepth: effectiveDepth });
  }
  const selectedDepth = depthSelection.selectedDepth;
  const resolvedPrimaryLabel = primaryLabel ?? ((depth: SerpDepth) => t("runCheck", { depth }));
  const { readOnly } = useProjectWriteMode();

  return (
    <div className="flex flex-wrap gap-2">
      <KeywordDataRefresh />
      {canUpdateKeyword && showCheck ? (
        <ProjectReadOnlyTooltip>
          <CheckDepthSplitButton
            actionLabel={
              runActive
                ? t("checking")
                : (runCheckActionLabel(runPending, resolvedPrimaryLabel, selectedDepth) ??
                  t("starting"))
            }
            compactActionLabel={
              runActive
                ? t("checking")
                : runPending
                  ? t("starting")
                  : typeof primaryLabel === "string"
                    ? primaryLabel
                    : runLabels("runCheck")
            }
            caretAriaLabel={t("chooseDepth")}
            copy={{
              changeDefault: t("changeDefault"),
              depthMenu: t("depthMenu"),
              optionLabel: (depth) => t("topWithCost", { cost: "", depth }),
              shallowVisibility: t("shallowVisibility"),
            }}
            currentDepth={selectedDepth}
            disabled={readOnly || runPending || runActive}
            onAction={() => onRunCheck(selectedDepth)}
            onDepthChange={(depth) => setDepthSelection({ effectiveDepth, selectedDepth: depth })}
            optionLabel={(depth) => t("topWithCost", { cost: "", depth })}
            spinning={runPending || runActive}
          />
        </ProjectReadOnlyTooltip>
      ) : null}
    </div>
  );
}
