import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { type ActiveLocale, DEFAULT_LOCALE, parseActiveLocale } from "@/i18n/config";
import defaultMessages from "@/messages/core/en/project-alerts.json" with { type: "json" };
import { createFormatter, createTranslator } from "use-intl/core";
import type { AiSearchAlertEvidence } from "./ai-search-evidence";
import { AI_SEARCH_ALERT_PREVIEW_PAGES, aiSearchPagePreview } from "./ai-search-evidence";
import { aiSearchPageValueArgs } from "./ai-search-message-values";
import { formatAiSearchAlertPeriod } from "./ai-search-period-label";
import type { KeyedAlertSubject } from "./alert-subject";

function aiSearchDeliveryCopy(locale: ActiveLocale, messages: typeof defaultMessages) {
  const copy = messages.projectAlerts.feed.aiSearch;
  const t = createTranslator({
    locale,
    messages: {
      counts: copy.counts,
      deliveryAction: copy.deliveryAction,
      deliveryMore: copy.deliveryMore,
      deliveryPage: copy.deliveryPage,
      deliverySubject: copy.deliverySubject,
      digestBody: copy.digestBody,
      digestTitle: copy.digestTitle,
      period: copy.period,
      surfaceDiscover: copy.surface.discover,
      surfaceMultimodal: copy.surface.webMultimodal,
      surfaceWeb: copy.surface.web,
      title: copy.title,
    },
  });
  const format = createFormatter({ locale, timeZone: "UTC" });
  const headline = ({ metric, direction }: Pick<AiSearchAlertEvidence, "metric" | "direction">) =>
    t("title", { metric, direction });
  function surfaceLabel(scope: string) {
    switch (scope) {
      case "web":
        return t("surfaceWeb");
      case "webMultimodal":
        return t("surfaceMultimodal");
      case "discover":
        return t("surfaceDiscover");
      default:
        return scope;
    }
  }
  const labels = messages.projectAlerts.feed.digestLabels;
  return {
    action: t("deliveryAction"),
    // Header labels shared by keyword and AI Search digests.
    labels: { condition: labels.condition, project: labels.project, rule: labels.rule },
    headline,
    digestTitle(count: number) {
      return t("digestTitle", { count });
    },
    digestBody(scope: string, evidence: AiSearchAlertEvidence) {
      const first = evidence.pages[0];
      const summary = t("digestBody", {
        title: headline(evidence),
        page: aiSearchPagePreview(first.page),
        surface: surfaceLabel(scope),
        values: t("counts", aiSearchPageValueArgs(evidence.metric, first, format.number)),
      });
      const remaining = evidence.matchingItemCount - 1;
      return remaining > 0 ? `${summary} · ${t("deliveryMore", { count: remaining })}` : summary;
    },
    lines(
      subject: KeyedAlertSubject,
      evidence: AiSearchAlertEvidence,
      limit = AI_SEARCH_ALERT_PREVIEW_PAGES,
    ) {
      const pages = evidence.pages.slice(0, limit);
      const remaining = evidence.matchingItemCount - pages.length;
      return [
        t("deliverySubject", {
          property: subject.key,
          surface: surfaceLabel(subject.scope),
        }),
        t("period", {
          previous: formatAiSearchAlertPeriod(format, evidence.previous),
          current: formatAiSearchAlertPeriod(format, evidence.current),
        }),
        ...pages.map((row) =>
          t("deliveryPage", {
            page: aiSearchPagePreview(row.page),
            values: t("counts", aiSearchPageValueArgs(evidence.metric, row, format.number)),
          }),
        ),
        ...(remaining > 0 ? [t("deliveryMore", { count: remaining })] : []),
      ];
    },
  };
}

export const defaultAiSearchDeliveryCopy = aiSearchDeliveryCopy(DEFAULT_LOCALE, defaultMessages);
export type AiSearchDeliveryCopy = ReturnType<typeof aiSearchDeliveryCopy>;

export async function localizedAiSearchDeliveryCopy(locale?: string) {
  const active = parseActiveLocale(locale) ?? DEFAULT_LOCALE;
  return active === DEFAULT_LOCALE
    ? defaultAiSearchDeliveryCopy
    : aiSearchDeliveryCopy(active, await loadCoreMessages(active, ["projectAlerts"]));
}
