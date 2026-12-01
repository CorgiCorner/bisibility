"use client";

import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/Button";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { HistoryDrawer } from "./HistoryDrawer";
import type { HistoryAdapter } from "./history-adapter";

export function ResearchHistoryButton({
  adapter,
  size = "input",
  variant = "outline",
}: Readonly<{
  adapter: HistoryAdapter;
  size?: ButtonSize;
  variant?: ButtonVariant;
}>) {
  const t = useTranslations("researchHistory");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} size={size} type="button" variant={variant}>
        {t("title")}
      </Button>
      <HistoryDrawer adapter={adapter} onClose={() => setOpen(false)} open={open} />
    </>
  );
}
