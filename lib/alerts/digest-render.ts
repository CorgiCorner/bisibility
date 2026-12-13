import { escapeHtml } from "@/lib/email/escape-html";
import { type AiSearchDeliveryCopy, defaultAiSearchDeliveryCopy } from "./ai-search-delivery-copy";
import { alertCountLabel } from "./count-label";
import type { TriggeredAlertDeliveryPayload } from "./delivery";
import { keyedAlertDeliveryLines, slackEvidenceLine } from "./keyed-alert-delivery";
import { ALERT_DIGEST_MAX_ITEMS } from "./limits";
import { buildAlertDigestWebhookBody } from "./webhook-envelope";

type AlertDigestRenderInput = {
  alerts: TriggeredAlertDeliveryPayload[];
  conditionType: string;
  createdAt: Date;
  projectDomain: string;
  projectId: string;
  projectName: string;
  ruleId: string;
  ruleName: string;
  suppressedTodayCount: number;
};

function positionLabel(position: number | null) {
  return position ? `#${position}` : "No rank";
}

function visibleLines(
  alerts: TriggeredAlertDeliveryPayload[],
  copy: AiSearchDeliveryCopy,
  forSlack = false,
) {
  const visible = alerts
    .slice(0, ALERT_DIGEST_MAX_ITEMS)
    .map((alert) =>
      alert.subject
        ? [copy.headline(alert.evidence), ...keyedAlertDeliveryLines(alert, undefined, copy)].map(
            (line) => (forSlack ? slackEvidenceLine(line) : line),
          )
        : [
            `${alert.keyword}: ${positionLabel(alert.beforePosition)} -> ${positionLabel(alert.afterPosition)}`,
          ],
    );
  const hidden = alerts.length - visible.length;
  return hidden > 0 ? [...visible.flat(), `+${hidden} more`] : visible.flat();
}

export function renderAlertDigest(
  input: AlertDigestRenderInput,
  copy: AiSearchDeliveryCopy = defaultAiSearchDeliveryCopy,
) {
  const count = input.alerts.length;
  const [first] = input.alerts;
  const keyed = Boolean(first?.subject);
  const title = first?.subject
    ? count === 1
      ? copy.headline(first.evidence)
      : copy.digestTitle(count)
    : alertCountLabel(count);
  const subject = `[bisibility] ${title} - ${input.ruleName} - ${input.projectName}`;
  const lines = visibleLines(input.alerts, copy);
  const suppressionSummary =
    input.suppressedTodayCount > 0
      ? `${alertCountLabel(input.suppressedTodayCount)} suppressed after the daily delivery-batch cap; suppressed alerts remain visible in bisibility.`
      : null;
  const header = [
    subject,
    `${copy.labels.rule}: ${input.ruleName}`,
    ...(keyed ? [] : [`${copy.labels.condition}: ${input.conditionType}`]),
    `${copy.labels.project}: ${input.projectDomain}`,
  ];
  const intro = [...header, ...(suppressionSummary ? [suppressionSummary] : []), ""];
  const text = [...intro, ...lines].join("\n");
  const html = [
    `<h2>${escapeHtml(subject)}</h2>`,
    `<p><strong>${escapeHtml(copy.labels.rule)}:</strong> ${escapeHtml(input.ruleName)}</p>`,
    keyed
      ? ""
      : `<p><strong>${escapeHtml(copy.labels.condition)}:</strong> ${escapeHtml(input.conditionType)}</p>`,
    `<p><strong>${escapeHtml(copy.labels.project)}:</strong> ${escapeHtml(input.projectDomain)}</p>`,
    suppressionSummary ? `<p>${escapeHtml(suppressionSummary)}</p>` : "",
    `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
  ].join("");

  return {
    email: { html, subject, text },
    slackText: [...intro, ...visibleLines(input.alerts, copy, true)].join("\n"),
    webhookBody: buildAlertDigestWebhookBody(
      {
        alert_count: count,
        alerts: input.alerts,
        condition_type: input.conditionType,
        project_domain: input.projectDomain,
        project_id: input.projectId,
        rule_id: input.ruleId,
        rule_name: input.ruleName,
        suppressed_today_count: input.suppressedTodayCount,
      },
      input.createdAt.toISOString(),
    ),
  };
}
