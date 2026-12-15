"use client";

import { useTranslations } from "next-intl";

/** Sibling screen-reader status announcement rendered outside `[aria-busy="true"]`. */
export function LoadingStatus({ text }: Readonly<{ text?: string }>) {
  const t = useTranslations("shared");

  return (
    <span role="status" className="sr-only">
      {text ?? t("businessLocations.loading")}
    </span>
  );
}
