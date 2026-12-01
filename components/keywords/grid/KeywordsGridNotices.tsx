import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { AlertBannerStack } from "@/components/ui/AlertBannerStack";
import type { KeywordCheckState } from "@/lib/queries/keyword-row";
import { projectRunsPath } from "@/lib/routing/project-runs-path";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

type KeywordsGridNoticesProps = {
  checkStates: KeywordCheckState[];
  projectId: string;
};

type EmptyRankNotice = {
  action?: { href: string; icon?: "arrow"; label: string };
  detail: ReactNode;
  title: string;
};

type NoticesTranslations = ReturnType<typeof useTranslations<"projectRankTracker.list.notices">>;

function emptyRankNotice({
  checkStates,
  projectRef,
  readOnly,
  t,
}: {
  checkStates: KeywordCheckState[];
  projectRef: string;
  readOnly: boolean;
  t: NoticesTranslations;
}): EmptyRankNotice | null {
  if (readOnly) {
    return {
      detail: t("migrationHoldDetail"),
      title: t("migrationHoldTitle"),
    };
  }
  if (checkStates.includes("running")) {
    return {
      action: {
        href: projectRunsPath(projectRef),
        icon: "arrow",
        label: t("viewCheckRuns"),
      },
      detail: t("runningDetail"),
      title: t("runningTitle"),
    };
  }
  if (checkStates.some((state) => state === "not_ranked")) {
    return {
      action: {
        href: projectRunsPath(projectRef),
        icon: "arrow",
        label: t("viewCheckRuns"),
      },
      detail: t("notRankedDetail"),
      title: t("notRankedTitle"),
    };
  }
  return null;
}

export function KeywordsGridNotices({
  checkStates,
  projectId,
}: Readonly<KeywordsGridNoticesProps>) {
  const t = useTranslations("projectRankTracker.list.notices");
  const { readOnly } = useProjectWriteMode();
  const rankNotice = emptyRankNotice({ checkStates, projectRef: projectId, readOnly, t });
  if (!rankNotice) return null;

  return (
    <AlertBannerStack>
      <AlertBanner tint="yellow" {...rankNotice} />
    </AlertBannerStack>
  );
}
