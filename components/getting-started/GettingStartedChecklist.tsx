"use client";

import {
  type CompetitorSetupActions,
  ConfirmCompetitorsStep,
} from "@/components/getting-started/ConfirmCompetitorsStep";
import { Card } from "@/components/ui/Card";
import { PillBadge } from "@/components/ui/Pill";
import { Sheet } from "@/components/ui/Sheet";
import { track } from "@/lib/analytics/client";
import {
  resolveSetupProgress,
  type SetupChecklistStep,
  type SetupCompletionResult,
  type SetupContext,
  type SetupCta,
  type SetupStepId,
  type SetupStepState,
  setupChecklistSteps,
  sortChecklistSteps,
} from "@/lib/getting-started/setup-steps";
import { useMediaQuery } from "@/lib/ui/use-media-query";
import { CaretRightIcon as CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { StepGlyph } from "./StepGlyph";
import { StepStateMeta } from "./StepStateMeta";
import { useChecklistReorderAnimation } from "./use-checklist-reorder-animation";
import { VideoWalkthrough } from "./VideoWalkthrough";
import { Walkthrough } from "./Walkthrough";

type GettingStartedChecklistProps =
  | { readOnly: true; steps: readonly SetupChecklistStep[] }
  | {
      competitorActions: CompetitorSetupActions;
      context: SetupContext;
      hideOrdinaryRunCta?: boolean;
      now: Date;
      onCta: (cta: SetupCta) => void;
      readOnly?: false;
    };

function StepResultBadge({ id, result }: Readonly<{ id: string; result: SetupCompletionResult }>) {
  const t = useTranslations("projectGettingStarted.result");
  const label =
    "completedChecks" in result
      ? t("completedChecks", { count: result.completedChecks })
      : result.label;
  const additional = "additional" in result ? result.additional : undefined;
  return (
    <PillBadge
      className="max-w-full whitespace-normal normal-case tracking-normal"
      id={id}
      size="xs"
    >
      <span aria-hidden={additional ? true : undefined} className="min-w-0 wrap-anywhere">
        {label}
        {additional ? ` ${t("moreCount", { count: additional.count })}` : null}
      </span>
      {additional ? (
        <span className="sr-only">
          {label} {t(`more.${additional.kind}`, { count: additional.count })}
        </span>
      ) : null}
    </PillBadge>
  );
}

export function GettingStartedChecklist(props: Readonly<GettingStartedChecklistProps>) {
  const interactive = props.readOnly ? null : props;
  const t = useTranslations("projectGettingStarted");
  const rawSteps = props.readOnly
    ? props.steps
    : setupChecklistSteps(props.context, resolveSetupProgress(props.context).steps);
  const steps = sortChecklistSteps(rawSteps);
  const { listRef, registerItem } = useChecklistReorderAnimation(
    steps.map(({ definition }) => definition.id),
  );
  const initialId =
    steps.find(({ state }) => state.family !== "done" && state.family !== "skipped")?.definition
      .id ?? steps[0]?.definition.id;
  const isDesktop = useMediaQuery("(min-width:1024px)");
  const [selectedId, setSelectedId] = useState(initialId);
  const [mobileOpenId, setMobileOpenId] = useState<SetupStepId | null>(null);
  const selected = steps.find(({ definition }) => definition.id === selectedId) ?? steps[0];
  const mobileOpen = steps.find(({ definition }) => definition.id === mobileOpenId);

  function selectStep(id: SetupStepId) {
    setSelectedId(id);
    if (!isDesktop) setMobileOpenId(id);
  }

  function recordCta(step: SetupStepId, cta: SetupCta, kind: "accelerate" | "primary") {
    track("getting_started_cta_clicked", { cta: kind, step });
    interactive?.onCta(cta);
  }

  function renderStepContent(id: SetupStepId, state: SetupStepState, expanded?: boolean) {
    if (!interactive) return null;
    if (id === "confirm_competitors") {
      return (
        <ConfirmCompetitorsStep
          actions={interactive.competitorActions}
          projectId={interactive.context.project.publicRef ?? ""}
          state={state}
          suggestions={interactive.context.competitorSuggestions}
        />
      );
    }
    return (
      <Walkthrough
        expanded={expanded}
        hideRunCta={interactive.hideOrdinaryRunCta}
        id={id}
        onCta={(cta) => recordCta(id, cta, "primary")}
        state={state}
      />
    );
  }

  const showVideoColumn =
    interactive &&
    selected &&
    !(interactive.hideOrdinaryRunCta && selected.definition.id === "first_check");

  return (
    <Card className="overflow-hidden p-0" radius="card">
      <div
        className={`grid min-w-0 ${showVideoColumn ? "lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" : ""}`}
      >
        <section aria-label={t("header.label")} className="min-w-0">
          <ol ref={listRef} className="m-0 list-none p-0">
            {steps.map(({ definition, result, state }, index) => {
              const titleId = `setup-step-${definition.id}-title`;
              const metaId = `setup-step-${definition.id}-meta`;
              const panelId = `setup-walkthrough-${definition.id}`;
              const hasMeta = ["waiting", "running", "blocked"].includes(state.family);
              const expanded =
                interactive !== null && (isDesktop ? selectedId : mobileOpenId) === definition.id;
              return (
                <li
                  ref={registerItem(definition.id)}
                  className={index === 0 ? "" : "border-t border-border"}
                  data-step-id={definition.id}
                  key={definition.id}
                >
                  <div
                    className={`relative flex items-center gap-3 px-5 pt-3.5 ${expanded ? "pb-1.5" : "pb-3.5"}`}
                  >
                    {interactive ? (
                      <button
                        aria-controls={panelId}
                        aria-describedby={hasMeta || result ? metaId : undefined}
                        aria-expanded={expanded}
                        aria-labelledby={titleId}
                        className="absolute inset-0 z-0 rounded-none bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-control"
                        onClick={() => selectStep(definition.id)}
                        type="button"
                      />
                    ) : null}
                    <StepGlyph
                      blocked={state.family === "blocked"}
                      done={state.family === "done"}
                      skipped={state.family === "skipped"}
                    />
                    <span className={`min-w-0 flex-1 ${interactive ? "pointer-events-none" : ""}`}>
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className={`min-w-0 wrap-anywhere text-[13.5px] font-semibold leading-5 ${state.family === "done" ? "text-fg-muted line-through" : "text-fg"}`}
                          id={titleId}
                        >
                          {t(`steps.${definition.id}`)}
                        </span>
                        {result ? <StepResultBadge id={metaId} result={result} /> : null}
                      </span>
                      {interactive && hasMeta ? (
                        <StepStateMeta
                          hideRunCta={interactive.hideOrdinaryRunCta}
                          id={metaId}
                          now={interactive.now}
                          onCta={(cta) => recordCta(definition.id, cta, "accelerate")}
                          state={state}
                        />
                      ) : null}
                    </span>
                    {interactive && !expanded ? (
                      <CaretRight
                        aria-hidden
                        className="pointer-events-none shrink-0 text-fg-muted"
                        size={13}
                        weight="regular"
                      />
                    ) : null}
                  </div>
                  {interactive ? (
                    <div
                      aria-hidden={!expanded}
                      className={`grid overflow-hidden transition-none motion-safe:[transition:grid-template-rows_.24s_cubic-bezier(.32,.72,0,1),opacity_.18s_ease] ${expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                      data-testid={`setup-step-panel-${definition.id}`}
                      id={panelId}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <div className="pb-3 pl-[52px] pr-5">
                          {isDesktop ? renderStepContent(definition.id, state, expanded) : null}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
        {showVideoColumn ? (
          <section className="hidden min-w-0 self-start p-5 lg:flex">
            <VideoWalkthrough
              step={selected.definition.id}
              videoRef={selected.definition.videoRef}
            />
          </section>
        ) : null}
      </div>
      {interactive && !isDesktop && mobileOpen ? (
        <Sheet
          onClose={() => setMobileOpenId(null)}
          open
          title={t(`steps.${mobileOpen.definition.id}`)}
        >
          {renderStepContent(mobileOpen.definition.id, mobileOpen.state)}
        </Sheet>
      ) : null}
    </Card>
  );
}
