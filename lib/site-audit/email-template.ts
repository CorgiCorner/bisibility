import "server-only";

import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import type { AppLocale } from "@/i18n/config";
import type { CoreMessages } from "@/i18n/core-messages.generated";
import { createIntlTranslator } from "@/i18n/translator.server";
import { type DateFormat, formatDate } from "@/lib/dates/format";
import { escapeHtml } from "@/lib/email/escape-html";
import { appPath } from "@/lib/routing/app-path";
import type { _Translator } from "next-intl";
import {
  type SiteAuditIssueGroup,
  type SiteAuditIssueOverview,
  siteAuditRuleSeverity,
} from "./issue-overview";

export type SiteAuditEmailContext =
  | { kind: "unverified"; limit: number }
  | { kind: "free_cap"; limit: number }
  | { kind: "paid" };

export type SiteAuditEmailBase = {
  locale: AppLocale;
  origin: string;
  projectPublicId: string;
  domain: string;
  unsubscribeProjectConfirmUrl: string;
  unsubscribeAllConfirmUrl: string;
};

export type SiteAuditEmailInput = SiteAuditEmailBase & {
  dateFormat?: DateFormat;
  projectName: string;
  reportPublicId: string;
  completedAt: Date;
  pagesCrawled: number;
  healthScore: number;
  errors: number;
  warnings: number;
  notices: number;
  overview: SiteAuditIssueOverview;
  context: SiteAuditEmailContext;
};

type Translator = _Translator<Pick<CoreMessages, "projectSiteAudit">>;

const FONT_STACK = "system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const MONO_STACK = "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace";
const EMAIL_STYLE =
  ":root{color-scheme:light dark;supported-color-schemes:light dark}" +
  "@media only screen and (max-width:560px){.card-pad{padding-left:18px!important;padding-right:18px!important}.stack-col{display:block!important;width:100%!important;padding-left:0!important;padding-right:0!important;text-align:left!important}.stack-gap{padding-top:12px!important}.kpi-cell{padding:12px 10px!important}}" +
  "@media (prefers-color-scheme:dark){.e-bg{background-color:#0C0C0C!important}.e-card{background-color:#171717!important;border-color:#2A2A2A!important}.e-surface{background-color:#121212!important;border-color:#2A2A2A!important}.e-border{border-color:#2A2A2A!important}.e-row-border{border-color:#242424!important}.e-fg{color:#F2F2F2!important}.e-muted{color:#A0A0A0!important}.e-ok{color:#6EE7A0!important}.e-err{color:#F87171!important}.e-warn{color:#FBBF24!important}.e-info{color:#7AA7F9!important}.e-pill{background-color:#222222!important;border-color:#303030!important;color:#D4D4D4!important}.e-pill-good{background-color:#11261A!important;color:#6EE7A0!important}.e-pill-bad{background-color:#331414!important;color:#FCA5A5!important}.e-track{background-color:#2A2A2A!important}.e-btn-primary{background-color:#F2F2F2!important;color:#0A0A0A!important}.e-btn-outline{background-color:#1E1E1E!important;border-color:#333333!important;color:#F2F2F2!important}.e-fixed{background-color:#11261A!important;border-color:#1E422D!important;color:#6EE7A0!important}.e-fixed .e-fixed-sub{color:#A7F3C5!important}.e-check{background-color:#1F6C40!important;color:#FFFFFF!important}}";

const SEV_COLOR = { error: "#B7352B", warning: "#E0A93B", info: "#4F86E8" } as const;

const scoreBarColor = (s: number) => (s >= 85 ? "#3C9A63" : s >= 60 ? "#E0A93B" : "#B7352B");
const deltaLabel = (v?: number) => (v ? (v > 0 ? `+${v}` : `${v}`) : "");
const pillBadgeHtml = (text: string, tone: "good" | "bad") => {
  const [bg, fg, cls] =
    tone === "good" ? ["#EAF5EE", "#1F6C40", "e-pill-good"] : ["#FCECEB", "#A32D27", "e-pill-bad"];
  return `<span class="${cls}" style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background-color:${bg};color:${fg};font-size:11.5px;line-height:16px;font-weight:600;font-variant-numeric:tabular-nums;vertical-align:middle;">${escapeHtml(text)}</span>`;
};
const deltaPillHtml = (value?: number, goodWhenNegative = false) =>
  value
    ? pillBadgeHtml(deltaLabel(value), (goodWhenNegative ? value < 0 : value > 0) ? "good" : "bad")
    : "";

function impactChips(t: Translator, { impact }: SiteAuditIssueGroup): string[] {
  if (!impact) return [];
  const k = "projectSiteAudit.findings.impact";
  return [
    impact.clicks > 0 ? t(`${k}.clicks`, { count: impact.clicks }) : "",
    impact.top10Keywords > 0 ? t(`${k}.top10`, { count: impact.top10Keywords }) : "",
    impact.aiCitations > 0 ? t(`${k}.aiCitations`, { count: impact.aiCitations }) : "",
  ].filter(Boolean);
}

function buildSubject(t: Translator, i: SiteAuditEmailInput): string {
  const diff = i.overview.diff;
  const topIssue = i.overview.groups.find((g) => siteAuditRuleSeverity(g.rule) !== "info");
  if (diff && (diff.healthScoreDelta < 0 || diff.newErrors > 0) && topIssue) {
    return t("projectSiteAudit.email.subjectRegression", {
      domain: i.domain,
      topIssue: t(`projectSiteAudit.findings.rules.${topIssue.rule}`),
      count: topIssue.count,
      score: String(i.healthScore),
      delta: deltaLabel(diff.healthScoreDelta) || "0",
    });
  }
  if (diff && diff.healthScoreDelta > 0) {
    return t("projectSiteAudit.email.subjectImproved", {
      domain: i.domain,
      score: String(i.healthScore),
      delta: deltaLabel(diff.healthScoreDelta),
    });
  }
  return t("projectSiteAudit.email.subjectDefault", {
    domain: i.domain,
    score: String(i.healthScore),
    pages: i.pagesCrawled,
  });
}

const primaryCtaHtml = (href: string, label: string) =>
  `<a class="e-btn-primary" href="${escapeHtml(href)}" style="display:inline-block;padding:10px 16px;mso-padding-alt:10px 16px;border-radius:6px;background-color:#171717;color:#FAFAFA;font-size:13px;line-height:18px;font-weight:600;text-decoration:none;white-space:nowrap;">${escapeHtml(label)}</a>`;

function severityStripHtml(t: Translator, i: SiteAuditEmailInput): string {
  const rows: [string, string, number, string, string][] = [
    [
      "#B7352B",
      t("projectSiteAudit.email.errorsLabel"),
      i.errors,
      ...(i.errors > 0 ? (["#A32D27", "e-err"] as const) : (["#1F6C40", "e-ok"] as const)),
    ],
    [
      "#E0A93B",
      t("projectSiteAudit.email.warningsLabel"),
      i.warnings,
      ...(i.warnings > 0 ? (["#77580F", "e-warn"] as const) : (["#0A0A0A", "e-fg"] as const)),
    ],
    [
      "#4F86E8",
      t("projectSiteAudit.email.noticesLabel"),
      i.notices,
      ...(i.notices > 0 ? (["#315EAC", "e-info"] as const) : (["#0A0A0A", "e-fg"] as const)),
    ],
  ];
  return rows
    .map(([dot, label, count, color, valCls], idx) => {
      const cls = idx < 2 ? "kpi-cell e-border" : "kpi-cell";
      const b = idx < 2 ? "border-right:1px solid #ECECEC;" : "";
      return `<td class="${cls}" width="33%" style="padding:12px 16px;${b}vertical-align:middle;"><span style="display:inline-block;width:7px;height:7px;border-radius:999px;background-color:${dot};margin-right:6px;vertical-align:1px;"></span><span class="e-muted" style="font-size:11.5px;font-weight:500;color:#6D6D6D;">${escapeHtml(label)}</span><div class="${valCls}" style="margin-top:4px;font-size:18px;line-height:22px;font-weight:600;font-variant-numeric:tabular-nums;color:${color};">${count}</div></td>`;
    })
    .join("");
}

function scoreBarHtml(score: number): string {
  const cell = (w: number, fill: boolean) =>
    `<td width="${w}%"${fill ? ` bgcolor="${scoreBarColor(score)}"` : ""} height="6" style="height:6px;line-height:6px;font-size:0;${fill ? `background-color:${scoreBarColor(score)};border-radius:999px;` : ""}">&nbsp;</td>`;
  if (score >= 100) return cell(100, true);
  if (score <= 0) return cell(100, false);
  return cell(score, true) + cell(100 - score, false);
}

function emailShell(t: Translator, meta: SiteAuditEmailBase, preheader: string, bodyRows: string) {
  const logoUrl = `${meta.origin.replace(/\/+$/, "")}/bisibility-icon-400.png`;
  const footerHtml = `<a class="e-muted" href="${escapeHtml(meta.unsubscribeProjectConfirmUrl)}" style="color:#6D6D6D;text-decoration:underline;">${escapeHtml(t("projectSiteAudit.email.unsubscribeProject"))}</a> &middot; <a class="e-muted" href="${escapeHtml(meta.unsubscribeAllConfirmUrl)}" style="color:#6D6D6D;text-decoration:underline;">${escapeHtml(t("projectSiteAudit.email.unsubscribeAll"))}</a>`;
  return `<!doctype html><html lang="${escapeHtml(meta.locale)}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>${EMAIL_STYLE}</style></head><body class="e-bg" style="margin:0;padding:0;background-color:#FAFAFA;color:#0A0A0A;font-family:${FONT_STACK};-webkit-font-smoothing:antialiased;"><div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#FAFAFA;">${escapeHtml(preheader)}${"&zwnj;&nbsp;".repeat(24)}</div><table class="e-bg" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FAFAFA" style="width:100%;border-collapse:collapse;background-color:#FAFAFA;"><tr><td align="center" style="padding:28px 16px;"><!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]--><table class="e-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:#FFFFFF;border:1px solid #ECECEC;border-radius:12px;overflow:hidden;"><tr><td class="card-pad e-border" style="padding:16px 24px;border-bottom:1px solid #ECECEC;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td style="vertical-align:middle;"><table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;"><tr><td style="vertical-align:middle;"><img class="e-border" src="${escapeHtml(logoUrl)}" width="26" height="26" alt="bisibility" style="display:block;border:1px solid #ECECEC;border-radius:7px;"></td><td class="e-fg" style="padding-left:9px;vertical-align:middle;font-size:15px;font-weight:700;letter-spacing:-0.045em;color:#0A0A0A;">bisibility</td></tr></table></td><td align="right" style="vertical-align:middle;"><span class="e-pill" style="display:inline-block;padding:4px 9px;background-color:#F5F5F5;border:1px solid #ECECEC;border-radius:6px;font-family:${MONO_STACK};font-size:11.5px;line-height:15px;color:#0A0A0A;">${escapeHtml(meta.domain)}</span></td></tr></table></td></tr>${bodyRows}</table><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;"><tr><td class="e-muted" align="center" style="padding:18px 16px 6px;font-size:12px;line-height:18px;color:#6D6D6D;">${footerHtml}</td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
}

function outlineBtnHtml(href: string, label: string, compact = false): string {
  const pad = compact ? "5px 11px" : "7px 12px";
  return `<a class="e-btn-outline" href="${escapeHtml(href)}" style="display:inline-block;padding:${pad};border:1px solid #E5E5E5;border-radius:6px;background-color:#FFFFFF;color:#0A0A0A;font-size:12px;font-weight:600;text-decoration:none;">${escapeHtml(label)} &rarr;</a>`;
}

function renderIssueRowHtml(
  t: Translator,
  viewUrl: string,
  group: SiteAuditIssueGroup,
  hasBorder: boolean,
): string {
  const sev = siteAuditRuleSeverity(group.rule);
  const ruleName = t(`projectSiteAudit.findings.rules.${group.rule}`);
  const chips = impactChips(t, group);
  const fixUrl = `${viewUrl}&issue=${encodeURIComponent(group.rule)}&severity=${sev}`;
  const border = hasBorder ? "border-bottom:1px solid #F0F0F0;" : "";
  const cls = hasBorder ? "e-row-border" : "";
  const chipsHtml = chips.length
    ? `<div style="margin-top:4px;">${chips.map((c) => `<span class="e-pill" style="display:inline-block;margin:2px 4px 0 0;padding:2px 7px;background-color:#F5F5F5;border:1px solid #ECECEC;border-radius:4px;font-size:11px;line-height:15px;color:#525252;">${escapeHtml(c)}</span>`).join("")}</div>`
    : "";
  return `<tr><td class="${cls}" style="padding:12px 14px;${border}vertical-align:top;"><span style="display:inline-block;width:7px;height:7px;border-radius:999px;background-color:${SEV_COLOR[sev]};margin-right:8px;vertical-align:1px;"></span><span class="e-fg" style="font-size:13.5px;font-weight:600;color:#0A0A0A;">${escapeHtml(ruleName)}</span>${chipsHtml}</td><td class="${cls} e-fg" align="right" style="padding:12px 10px;${border}font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;color:#0A0A0A;white-space:nowrap;vertical-align:middle;">${group.count}${deltaPillHtml(group.delta, true)}</td><td class="${cls}" align="right" style="padding:12px 14px 12px 4px;${border}white-space:nowrap;vertical-align:middle;">${outlineBtnHtml(fixUrl, t("projectSiteAudit.email.fixAction"), true)}</td></tr>`;
}

function renderReportText(
  t: Translator,
  i: SiteAuditEmailInput,
  groups: SiteAuditIssueGroup[],
  url: string,
) {
  const diff = i.overview.diff;
  const textIssues = groups
    .map(
      (g) =>
        `- ${t(`projectSiteAudit.findings.rules.${g.rule}`)}: ${g.count}${deltaLabel(g.delta) ? ` (${deltaLabel(g.delta)})` : ""}`,
    )
    .join("\n");
  const issueSection = groups.length
    ? `${t("projectSiteAudit.email.topIssuesHeading")}\n${textIssues}`
    : `${t("projectSiteAudit.email.allClearTitle")}: ${t("projectSiteAudit.email.noIssuesFound")}`;
  return [
    t("projectSiteAudit.email.title", { projectName: i.projectName }),
    t("projectSiteAudit.email.subtitle", { pages: i.pagesCrawled, domain: i.domain }),
    `${t("projectSiteAudit.email.healthScoreLabel")}: ${i.healthScore}${diff ? ` (${deltaLabel(diff.healthScoreDelta) || "0"})` : ""}`,
    `${t("projectSiteAudit.email.errorsLabel")}: ${i.errors} | ${t("projectSiteAudit.email.warningsLabel")}: ${i.warnings} | ${t("projectSiteAudit.email.noticesLabel")}: ${i.notices}`,
    "",
    issueSection,
    "",
    `${t("projectSiteAudit.email.viewResults")}: ${url}`,
    `${t("projectSiteAudit.email.unsubscribeProject")}: ${i.unsubscribeProjectConfirmUrl}`,
    `${t("projectSiteAudit.email.unsubscribeAll")}: ${i.unsubscribeAllConfirmUrl}`,
  ].join("\n");
}

function diffBadgesHtml(t: Translator, diff: SiteAuditIssueOverview["diff"]) {
  if (!diff) return "";
  const e = diff.newErrors;
  const r = diff.resolvedErrors;
  return (
    (e > 0 ? pillBadgeHtml(t("projectSiteAudit.email.newErrorsCount", { count: e }), "bad") : "") +
    (r > 0
      ? pillBadgeHtml(t("projectSiteAudit.email.resolvedErrorsCount", { count: r }), "good")
      : "")
  );
}

function contextCalloutHtml(
  t: Translator,
  input: SiteAuditEmailInput,
  origin: string,
  basePath: string,
) {
  const ctx = input.context;
  const key =
    ctx.kind === "unverified" ? "ctaVerify" : ctx.kind === "free_cap" ? "ctaUpgrade" : "ctaPaid";
  const href =
    ctx.kind === "unverified"
      ? basePath
      : ctx.kind === "free_cap"
        ? `${origin}/pricing`
        : `${origin}${appPath(input.projectPublicId, "settings/alerts")}`;
  const body =
    ctx.kind === "unverified"
      ? t("projectSiteAudit.email.ctaVerifyBody", { domain: input.domain, limit: ctx.limit })
      : ctx.kind === "free_cap"
        ? t("projectSiteAudit.email.ctaUpgradeBody", { limit: ctx.limit })
        : t("projectSiteAudit.email.ctaPaidBody");
  return `<tr><td class="card-pad" style="padding:0 24px 24px;"><table class="e-surface" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#F9F9F9" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#F9F9F9;border:1px solid #ECECEC;border-radius:10px;"><tr><td class="stack-col" style="padding:14px 16px;vertical-align:middle;"><div class="e-fg" style="font-size:13px;font-weight:600;color:#0A0A0A;">${escapeHtml(t(`projectSiteAudit.email.${key}Title`))}</div><p class="e-muted" style="margin:3px 0 0;font-size:12px;line-height:18px;color:#6D6D6D;">${escapeHtml(body)}</p></td><td class="stack-col stack-gap" align="right" style="padding:14px 16px;vertical-align:middle;white-space:nowrap;">${outlineBtnHtml(href, t(`projectSiteAudit.email.${key}Action`))}</td></tr></table></td></tr>`;
}

function issuesSectionHtml(
  t: Translator,
  i: SiteAuditEmailInput,
  groups: SiteAuditIssueGroup[],
  url: string,
) {
  const items = (i.overview.diff?.resolvedRules ?? [])
    .slice(0, 4)
    .map((r) =>
      escapeHtml(`${t(`projectSiteAudit.findings.rules.${r.rule}`)} (${r.previousCount})`),
    );
  const rCls = groups.length ? "e-fixed" : "e-surface e-muted";
  const rBg = groups.length
    ? "background-color:#F4FBF6;border:1px solid #D7EEDF;color:#1F6C40;"
    : "background-color:#F9F9F9;border:1px solid #ECECEC;color:#525252;";
  const resolvedStrip = items.length
    ? `<div class="${rCls}" style="margin-top:12px;padding:10px 14px;${rBg}border-radius:8px;font-size:12px;line-height:18px;"><span style="font-weight:600;">${escapeHtml(t("projectSiteAudit.findings.diff.resolvedTitle"))}:</span> ${items.join(" &middot; ")}</div>`
    : "";

  if (!groups.length) {
    const noticeCta =
      i.notices > 0
        ? `<td class="stack-col stack-gap" align="right" style="vertical-align:middle;white-space:nowrap;padding-left:12px;">${outlineBtnHtml(`${url}&tab=issues`, t("projectSiteAudit.email.viewAllIssues"), true)}</td>`
        : "";
    return `<tr><td class="card-pad" style="padding:0 24px 20px;"><table class="e-fixed" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#F4FBF6" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#F4FBF6;border:1px solid #D7EEDF;border-radius:10px;"><tr><td style="padding:16px 18px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td width="36" valign="middle"><div class="e-check" style="width:28px;height:28px;border-radius:999px;background-color:#1F6C40;color:#FFFFFF;font-size:14px;line-height:28px;font-weight:700;text-align:center;">&#10003;</div></td><td valign="middle" style="padding-left:12px;"><div class="e-ok" style="font-size:14px;line-height:20px;font-weight:600;color:#14532D;">${escapeHtml(t("projectSiteAudit.email.allClearTitle"))}</div><div class="e-fixed-sub" style="margin-top:2px;font-size:12.5px;line-height:18px;color:#3E6B50;">${escapeHtml(t("projectSiteAudit.email.noIssuesFound"))}</div></td>${noticeCta}</tr></table></td></tr></table>${resolvedStrip}</td></tr>`;
  }

  const rows = groups
    .map((g, idx) => renderIssueRowHtml(t, url, g, idx < groups.length - 1))
    .join("");
  return `<tr><td class="card-pad" style="padding:0 24px 20px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin-bottom:8px;border-collapse:collapse;"><tr><td class="e-muted" style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#6D6D6D;">${escapeHtml(t("projectSiteAudit.email.topIssuesHeading"))}</td><td align="right"><a class="e-fg" href="${escapeHtml(`${url}&tab=issues`)}" style="font-size:12px;font-weight:600;color:#0A0A0A;text-decoration:none;">${escapeHtml(t("projectSiteAudit.email.viewAllIssues"))} &rarr;</a></td></tr></table><table class="e-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#FFFFFF;border:1px solid #ECECEC;border-radius:10px;overflow:hidden;">${rows}</table>${resolvedStrip}</td></tr>`;
}

export async function renderSiteAuditEmail(input: SiteAuditEmailInput) {
  const messages = await loadCoreMessages(input.locale, ["projectSiteAudit"]);
  const t = createIntlTranslator(input.locale, messages, { timeZone: "UTC" });
  const origin = input.origin.replace(/\/+$/, "");
  const basePath = `${origin}${appPath(input.projectPublicId, "site-audit")}`;
  const viewUrl = `${basePath}?audit=${encodeURIComponent(input.reportPublicId)}`;
  const dateLabel = formatDate(
    input.completedAt.toISOString().slice(0, 10),
    input.dateFormat ?? "month_first",
  );
  const diff = input.overview.diff;
  const topGroups = input.overview.groups
    .filter((g) => siteAuditRuleSeverity(g.rule) !== "info")
    .slice(0, 8);
  const clampedScore = Math.max(0, Math.min(100, Math.round(input.healthScore)));
  const scoreRightBadges =
    diffBadgesHtml(t, diff) ||
    (!topGroups.length ? pillBadgeHtml(t("projectSiteAudit.email.allClearTitle"), "good") : "");

  const bodyRows = [
    `<tr><td class="card-pad" style="padding:24px 24px 18px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td class="stack-col" style="vertical-align:middle;padding-right:16px;"><div class="e-muted" style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#6D6D6D;">${escapeHtml(t("projectSiteAudit.email.kicker"))} &middot; ${escapeHtml(dateLabel)}</div><h1 class="e-fg" style="margin:6px 0 4px;font-size:21px;line-height:27px;font-weight:600;letter-spacing:-0.025em;color:#0A0A0A;">${escapeHtml(t("projectSiteAudit.email.title", { projectName: input.projectName }))}</h1><p class="e-muted" style="margin:0;font-size:13px;line-height:20px;color:#6D6D6D;">${escapeHtml(t("projectSiteAudit.email.subtitle", { pages: input.pagesCrawled, domain: input.domain }))}</p></td><td class="stack-col stack-gap" align="right" style="vertical-align:middle;">${primaryCtaHtml(viewUrl, t("projectSiteAudit.email.viewResults"))}</td></tr></table></td></tr>`,
    `<tr><td class="card-pad" style="padding:0 24px 20px;"><table class="e-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#FFFFFF;border:1px solid #ECECEC;border-radius:10px;overflow:hidden;"><tr><td style="padding:18px 20px 16px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td class="stack-col" style="vertical-align:bottom;"><div class="e-muted" style="font-size:11px;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:#6D6D6D;">${escapeHtml(t("projectSiteAudit.email.healthScoreLabel"))}</div><div style="margin-top:6px;"><span class="e-fg" style="font-size:32px;line-height:1;font-weight:700;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;color:#0A0A0A;">${input.healthScore}</span><span class="e-muted" style="margin-left:2px;font-size:14px;font-weight:500;color:#6D6D6D;">/100</span>${diff ? deltaPillHtml(diff.healthScoreDelta) : `<span class="e-muted" style="margin-left:8px;font-size:11.5px;font-weight:500;color:#6D6D6D;">${escapeHtml(t("projectSiteAudit.email.firstCrawl"))}</span>`}</div></td><td class="stack-col stack-gap" align="right" style="vertical-align:bottom;">${scoreRightBadges}</td></tr></table><table class="e-track" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#EFEFEF" style="width:100%;margin-top:14px;border-collapse:collapse;background-color:#EFEFEF;border-radius:999px;overflow:hidden;"><tr>${scoreBarHtml(clampedScore)}</tr></table></td></tr><tr><td class="e-surface e-border" bgcolor="#FAFAFA" style="background-color:#FAFAFA;border-top:1px solid #ECECEC;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;"><tr>${severityStripHtml(t, input)}</tr></table></td></tr></table></td></tr>`,
    issuesSectionHtml(t, input, topGroups, viewUrl),
    contextCalloutHtml(t, input, origin, basePath),
  ].join("");

  const preheader = `${t("projectSiteAudit.email.healthScoreLabel")}: ${input.healthScore}/100 (${input.errors} ${t("projectSiteAudit.email.errorsLabel")}, ${input.warnings} ${t("projectSiteAudit.email.warningsLabel")}) - ${input.domain}`;
  return {
    subject: buildSubject(t, input),
    html: emailShell(t, input, preheader, bodyRows),
    text: renderReportText(t, input, topGroups, viewUrl),
  };
}

export async function renderSiteAuditPauseEmail(input: SiteAuditEmailBase) {
  const messages = await loadCoreMessages(input.locale, ["projectSiteAudit"]);
  const t = createIntlTranslator(input.locale, messages, { timeZone: "UTC" });
  const resumeUrl = `${input.origin.replace(/\/+$/, "")}${appPath(input.projectPublicId, "site-audit")}`;
  const bodyRows = `<tr><td class="card-pad" style="padding:24px;"><h1 class="e-fg" style="margin:0 0 8px;font-size:20px;line-height:26px;font-weight:600;letter-spacing:-0.02em;color:#0A0A0A;">${escapeHtml(t("projectSiteAudit.email.pauseTitle"))}</h1><p class="e-muted" style="margin:0 0 18px;font-size:13px;line-height:20px;color:#6D6D6D;">${escapeHtml(t("projectSiteAudit.email.pauseBody", { domain: input.domain }))}</p>${primaryCtaHtml(resumeUrl, t("projectSiteAudit.email.pauseAction"))}</td></tr>`;
  const preheader = t("projectSiteAudit.email.pauseBody", { domain: input.domain });
  return {
    subject: t("projectSiteAudit.email.pauseSubject", { domain: input.domain }),
    html: emailShell(t, input, preheader, bodyRows),
    text: `${t("projectSiteAudit.email.pauseTitle")}\n\n${preheader}\n\n${t("projectSiteAudit.email.pauseAction")}: ${resumeUrl}\n${t("projectSiteAudit.email.unsubscribeProject")}: ${input.unsubscribeProjectConfirmUrl}\n${t("projectSiteAudit.email.unsubscribeAll")}: ${input.unsubscribeAllConfirmUrl}`,
  };
}
