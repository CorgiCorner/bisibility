import { GettingStartedChecklist } from "@/components/getting-started/GettingStartedChecklist";
import { GettingStartedCompletion } from "@/components/getting-started/GettingStartedCompletion";
import { GettingStartedFirstCheckController } from "@/components/getting-started/GettingStartedFirstCheckController";
import { GettingStartedHeaderProgress } from "@/components/getting-started/GettingStartedHeaderProgress";
import { GoFurtherCards } from "@/components/getting-started/GoFurtherCards";
import { setupProgressSummary } from "@/components/getting-started/getting-started-header-progress";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { resolveFirstCheckOfferSlot } from "@/components/onboarding/FirstCheckOfferExtension";
import { PageContent } from "@/components/shell/PageContent";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { acknowledgeGettingStarted } from "@/lib/actions/getting-started";
import { runCheckNow } from "@/lib/actions/rankCheck";
import {
  isSetupAcknowledgedAt,
  loadSetupAcknowledgedAt,
} from "@/lib/getting-started/setup-acknowledgement";
import { resolveSetupProgress, setupChecklistSteps } from "@/lib/getting-started/setup-steps";
import { getQuerySession } from "@/lib/queries/_auth";
import { getCheckHealth } from "@/lib/queries/check-health";
import { getKeywordRows } from "@/lib/queries/keywords";
import { loadSetupContext } from "@/lib/queries/setup-context";

type GettingStartedPageProps = { params: Promise<{ project: string }> };

export default async function GettingStartedPage({ params }: Readonly<GettingStartedPageProps>) {
  const [{ project }, runtime] = await Promise.all([params, resolveRegionalDocumentLocale()]);
  const [session, messages] = await Promise.all([
    getQuerySession(),
    // One boundary for the whole route. A nested provider REPLACES the payload instead of
    // merging it, so mounting the keyword-management boundary around the checklist dropped
    // `projectGettingStarted` for every step, walkthrough and competitor control below it.
    loadCoreMessages(runtime.locale, [
      "shared",
      "projectMarkets",
      "projectGettingStarted",
      "projectRankTracker",
      "projectRuns",
    ]),
  ]);
  const [context, rows, checkHealth, setupAcknowledgedAt] = await Promise.all([
    loadSetupContext(project),
    getKeywordRows(project),
    getCheckHealth(project),
    loadSetupAcknowledgedAt(session.user.id, project),
  ]);
  const baseProgress = resolveSetupProgress(context);
  const firstCheckOffer =
    baseProgress.completed || context.completedCheckCount > 0
      ? { offerActive: false, slot: null }
      : await resolveFirstCheckOfferSlot({
          locale: runtime.locale,
          projectRef: project,
          returnPath: `/app/${project}/getting-started`,
          surface: "getting_started",
        });
  const effectiveContext = firstCheckOffer.offerActive
    ? { ...context, freeFirstCheckAvailable: true }
    : context;
  const progress = firstCheckOffer.offerActive
    ? resolveSetupProgress(effectiveContext)
    : baseProgress;
  const completed = progress.completed;
  const acknowledged = completed && isSetupAcknowledgedAt(setupAcknowledgedAt);

  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <PageContent variant="constrained" className="grid gap-5">
        <GettingStartedHeaderProgress
          completionMode={acknowledged ? "state-b" : "state-a"}
          // Only the counts cross the boundary: a resolved step carries its definition, whose
          // `resolve(ctx)` function RSC refuses to serialize.
          progress={setupProgressSummary(progress)}
          projectRef={project}
        />
        {completed ? (
          <>
            <GettingStartedChecklist
              readOnly
              steps={setupChecklistSteps(context, progress.steps)}
            />
            <GettingStartedCompletion
              acknowledged={acknowledged}
              onAcknowledge={acknowledgeGettingStarted}
              projectRef={project}
            />
            <GoFurtherCards projectRef={project} />
          </>
        ) : (
          <>
            {firstCheckOffer.slot}
            <GettingStartedFirstCheckController
              context={effectiveContext}
              hideOrdinaryRunCta={firstCheckOffer.offerActive}
              now={new Date()}
              providerRate={checkHealth.providerRate}
              rows={rows}
              runCheckNowAction={runCheckNow}
            />
          </>
        )}
      </PageContent>
    </FeatureMessagesProvider>
  );
}
