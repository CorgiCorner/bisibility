"use client";

import {
  type KeywordMarketDefault,
  KeywordMarketField,
} from "@/components/keywords/KeywordMarketField";
import { AppDrawer } from "@/components/ui/AppDrawer";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/toast-context";
import type { saveKeywords } from "@/lib/actions/saved-keyword";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import { KEYWORD_TEXT_MAX } from "@/lib/schemas/keyword";
import { actionErrorMessage } from "@/lib/ui/action-error";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

type SaveKeywordDialogProps = {
  defaultMarket: KeywordMarketDefault;
  onClose: () => void;
  onSaved: () => void;
  open: boolean;
  projectId: string;
  projectMarkets?: ProjectMarketsView;
  saveKeywordsAction: typeof saveKeywords;
};

export function SaveKeywordDialog({
  defaultMarket,
  onClose,
  onSaved,
  open,
  projectId,
  projectMarkets,
  saveKeywordsAction,
}: Readonly<SaveKeywordDialogProps>) {
  const t = useTranslations("projectRankTracker.keywordImport.management.saved");
  const { showToast } = useToast();
  const id = useId();
  const submitting = useRef(false);
  const [keyword, setKeyword] = useState("");
  const [market, setMarket] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const location = market ?? defaultMarket.locationKey;
  async function save() {
    const text = keyword.trim();
    if (!text || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(undefined);
    try {
      const result = await saveKeywordsAction({ projectId, rows: [{ keyword: text, location }] });
      if (result.savedCount === 0) {
        setError(t("manualDuplicate"));
        return;
      }
      showToast(t("manualSaved"), { severity: "success" });
      onSaved();
      onClose();
    } catch (error) {
      setError(actionErrorMessage(error, t("manualFailed")));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <AppDrawer
      title={t("saveKeyword")}
      description={t("manualDescription")}
      onClose={() => {
        if (!submitting.current) onClose();
      }}
      onExited={() => {
        setKeyword("");
        setMarket(undefined);
        setError(undefined);
      }}
      open={open}
      footer={
        <div className="flex justify-end">
          <Button
            className="w-full sm:w-auto"
            disabled={pending || !keyword.trim()}
            form={id}
            loading={pending}
            size="input"
            type="submit"
          >
            {t("saveKeyword")}
          </Button>
        </div>
      }
    >
      <form
        className="grid min-w-0 gap-4"
        id={id}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <FormField htmlFor={`${id}-keyword`} label={t("keyword")}>
          <Input
            disabled={pending}
            id={`${id}-keyword`}
            maxLength={KEYWORD_TEXT_MAX}
            onChange={(event) => {
              setKeyword(event.currentTarget.value);
              setError(undefined);
            }}
            required
            value={keyword}
          />
        </FormField>
        <KeywordMarketField
          defaultMarket={defaultMarket}
          disabled={pending}
          label={t("manualMarket")}
          markets={projectMarkets?.markets ?? []}
          onChange={(value) => {
            setMarket(value);
            setError(undefined);
          }}
          value={location}
        />
        {error ? (
          <p className="m-0 text-ui-caption text-red-text" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </AppDrawer>
  );
}
