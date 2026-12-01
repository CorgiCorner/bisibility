"use client";

import { pickGridProps } from "./keywords-grid-projection";
import type { KeywordsGridProps } from "./keywords-grid-types";
import { SavedViewsControl } from "./SavedViewsControl";

const savedViewProps = [
  "activeFiltersSummary",
  "activeViewId",
  "config",
  "createSavedViewAction",
  "deletableSavedViewIds",
  "deleteSavedViewAction",
  "projectId",
  "savedViews",
] as const;
type Props = Pick<Parameters<typeof SavedViewsControl>[0], (typeof savedViewProps)[number]> & {
  createSavedViewAction: KeywordsGridProps["createSavedViewAction"];
  deleteSavedViewAction: KeywordsGridProps["deleteSavedViewAction"];
};

export function KeywordsGridScopeView(props: Readonly<Props>) {
  return <SavedViewsControl {...pickGridProps(props, savedViewProps)} />;
}
