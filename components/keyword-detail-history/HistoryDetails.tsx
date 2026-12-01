"use client";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useState } from "react";

const ShowHistoryDetails = createContext<((content: ReactNode) => void) | null>(null);

export function HistoryDetailsProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("projectRankTracker.keywordDetail.recordedHistory");
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState<ReactNode>(null);
  const show = useCallback((next: ReactNode) => {
    setContent(next);
    setOpen(true);
  }, []);

  return (
    <ShowHistoryDetails.Provider value={show}>
      {children}
      <Modal
        contentClassName="pt-2"
        open={open}
        onClose={() => setOpen(false)}
        title={t("detailToggle")}
      >
        <div className="space-y-3 text-sm text-fg-muted [overflow-wrap:anywhere]">{content}</div>
      </Modal>
    </ShowHistoryDetails.Provider>
  );
}

type HistoryDetailsProps = { children: ReactNode | (() => ReactNode) };

export function HistoryDetails(props: HistoryDetailsProps) {
  if (useContext(ShowHistoryDetails)) return <DetailsTrigger {...props} />;
  return (
    <HistoryDetailsProvider>
      <DetailsTrigger {...props} />
    </HistoryDetailsProvider>
  );
}

function DetailsTrigger({ children }: HistoryDetailsProps) {
  const t = useTranslations("projectRankTracker.keywordDetail.recordedHistory");
  const show = useContext(ShowHistoryDetails);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => show?.(typeof children === "function" ? children() : children)}
    >
      {t("detailToggle")}
    </Button>
  );
}
