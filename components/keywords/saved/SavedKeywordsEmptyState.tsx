import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ModuleMark } from "@/components/ui/ModuleMark";
import { appPath } from "@/lib/routing/app-path";
import { BookmarkSimpleIcon as BookmarkSimple } from "@phosphor-icons/react/dist/ssr/BookmarkSimple";
import Link from "next/link";

type SavedKeywordsEmptyStateProps = {
  copy: { browseResearch: string; emptyDescription: string; emptyTitle: string };
  projectRef: string;
};

/** Saving by hand is the primary action in the header; the card offers the other source. */
export function SavedKeywordsEmptyState({
  copy,
  projectRef,
}: Readonly<SavedKeywordsEmptyStateProps>) {
  return (
    <EmptyState
      action={
        <Button component={Link} href={appPath(projectRef, "keyword-research")} variant="secondary">
          {copy.browseResearch}
        </Button>
      }
      description={copy.emptyDescription}
      mark={<ModuleMark bordered icon={BookmarkSimple} />}
      title={copy.emptyTitle}
    />
  );
}
