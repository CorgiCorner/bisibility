"use client";
import {
  ScheduleReviewCancelled,
  useScheduleSpendReview,
} from "@/components/schedules/useScheduleSpendReview";
import { capacityActionClient } from "@/lib/capacity/action";
import { keywordCreateChange } from "@/lib/schedules/keyword-create-change";

const addKeywordsMatrix = capacityActionClient(addKeywordsMatrixCapacityAction);

import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import type { ExistingKeyword } from "@/components/keywords/AddKeywordCsvReviewModel";
import { hasActionWarning } from "@/components/keywords/action-utils";
import type { LocationFieldValue } from "@/components/keywords/LocationField";
import { presentSafeActionError } from "@/components/keywords/safe-action-error";
import { useToast } from "@/components/ui/toast-context";
import { addKeywordsMatrix as addKeywordsMatrixCapacityAction } from "@/lib/actions/keyword";
import type { AddKeywordDrawerForm, AddKeywordTab } from "@/lib/keywords/add-keyword-drawer-shared";
import type { SerpDevice } from "@/lib/serp/constants";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { DrawerCsvKeywordRow } from "./AddKeywordCsvRows";
import { type AddKeywordDrawerProps, addedKeywordResult } from "./AddKeywordDrawerExtensions";
import { addKeywordDrawerInput } from "./AddKeywordDrawerSubmit";

type UseAddKeywordDrawerSaveArgs = Pick<
  AddKeywordDrawerProps,
  "addKeywordsAction" | "addReturnHref" | "consumeSavedIds" | "onAdded"
> & {
  projectId: string;
  activeTab: AddKeywordTab;
  checkScheduleId?: string | null;
  csvRows?: DrawerCsvKeywordRow[];
  csvText: string;
  devices: SerpDevice[];
  existingKeywords: readonly ExistingKeyword[];
  locationKeys: string[];
  locationValue: LocationFieldValue;
  onClose: () => void;
  setActionError: (value: string | null) => void;
  setActionWarning: (value: string | null) => void;
};

export function useAddKeywordDrawerSave({
  projectId,
  activeTab,
  addKeywordsAction,
  addReturnHref,
  checkScheduleId,
  consumeSavedIds,
  csvRows,
  csvText,
  devices,
  existingKeywords,
  locationKeys,
  locationValue,
  onAdded,
  onClose,
  setActionError,
  setActionWarning,
}: UseAddKeywordDrawerSaveArgs) {
  const review = useScheduleSpendReview(projectId);
  const router = useRouter();
  const sharedErrors = useSharedErrorMessages();
  const { showToast } = useToast();
  const t = useTranslations("projectRankTracker.keywordImport.management.add");
  const save = useCallback(
    async (values: AddKeywordDrawerForm) => {
      setActionError(null);
      setActionWarning(null);
      const pending = addKeywordDrawerInput({
        activeTab,
        checkScheduleId,
        csvRows,
        csvText,
        devices,
        existingKeywords,
        locationKeys,
        locationValue,
        values,
      });
      if ("warning" in pending) return setActionWarning(t(pending.warning));
      try {
        const input = consumeSavedIds?.length
          ? { ...pending.input, consumeSavedIds: [...consumeSavedIds] }
          : pending.input;
        const result = await review.run(keywordCreateChange(input), (submission) =>
          activeTab === "manual"
            ? addKeywordsMatrix({ ...input, review: submission })
            : capacityActionClient(addKeywordsAction)({ ...input, review: submission }),
        );
        const addedKeywords = addedKeywordResult(result);
        const raw =
          result && typeof result === "object"
            ? (result as { created?: number; skippedDuplicates?: number })
            : null;
        const created = typeof raw?.created === "number" ? raw.created : addedKeywords.length;
        const skipped = typeof raw?.skippedDuplicates === "number" ? raw.skippedDuplicates : 0;
        if (hasActionWarning(result)) {
          setActionWarning(t("locationDegraded"));
          onAdded?.(addedKeywords, { locationKeys });
          router.refresh();
          return;
        }
        if (created > 0 || skipped > 0) {
          showToast(
            skipped > 0
              ? t("addedWithSkippedToast", {
                  created: String(created),
                  skipped: String(skipped),
                })
              : t("addedToast", { created: String(created) }),
            { severity: "success" },
          );
        }
        onAdded?.(addedKeywords, { locationKeys });
        onClose();
        if (addReturnHref) {
          router.push(addReturnHref);
          return;
        }
        router.refresh();
      } catch (error) {
        if (error instanceof ScheduleReviewCancelled) return;
        setActionError(presentSafeActionError(error, sharedErrors, t("addFailed")));
      }
    },
    [
      activeTab,
      addKeywordsAction,
      addReturnHref,
      checkScheduleId,
      consumeSavedIds,
      csvRows,
      csvText,
      devices,
      existingKeywords,
      locationKeys,
      locationValue,
      onAdded,
      onClose,
      router,
      review.run,
      setActionError,
      setActionWarning,
      sharedErrors,
      showToast,
      t,
    ],
  );
  return { save, dialog: review.dialog, isActive: review.isActive };
}
