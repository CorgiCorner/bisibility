"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useTranslations } from "next-intl";

export function PlatformIndexingUnavailable({ aiSearchHref }: Readonly<{ aiSearchHref: string }>) {
  const t = useTranslations("projectSearchInsights.copy");
  return (
    <Card size="md">
      <EmptyState
        compact
        action={
          <Button href={aiSearchHref} size="sm" variant="secondary">
            {t("backToAiSearch")}
          </Button>
        }
        description={t("platformIndexingDescription")}
        title={t("platformIndexingTitle")}
      />
    </Card>
  );
}
