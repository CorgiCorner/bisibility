"use client";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { appPath } from "@/lib/routing/app-path";
import { MapPinIcon as MapPin } from "@phosphor-icons/react/dist/csr/MapPin";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

type Props = {
  dialogs: ReactNode;
  marketLabel: string;
  paused?: boolean;
  projectRef: string;
};

/**
 * The empty state of ONE market. The project-level empty state answers a different question -
 * "this project tracks nothing yet" - and is left exactly as it was; standing inside a market
 * and being told about the project is what made the old copy misleading. Adding
 * keywords is the primary action in the header, so the card only offers the other way out: an
 * empty market usually already has a sibling worth copying from.
 */
export function KeywordsGridMarketEmpty({
  dialogs,
  marketLabel,
  paused = false,
  projectRef,
}: Readonly<Props>) {
  const t = useTranslations("projectRankTracker.list.marketEmpty");

  return (
    <section className="grid w-full min-w-0 gap-4">
      <EmptyState
        action={
          <Button component={Link} href={appPath(projectRef, "rank-tracker")} variant="secondary">
            {t("copyKeywords")}
          </Button>
        }
        description={
          paused
            ? t("pausedDescription", { market: marketLabel })
            : t("description", { market: marketLabel })
        }
        icon={<MapPin size={22} weight="regular" />}
        title={t("title", { market: marketLabel })}
      />
      {dialogs}
    </section>
  );
}
