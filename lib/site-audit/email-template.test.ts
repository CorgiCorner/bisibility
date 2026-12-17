import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { renderSiteAuditEmail, renderSiteAuditPauseEmail } from "./email-template";

const baseInput = {
  locale: "en" as const,
  dateFormat: "month_first" as const,
  origin: "https://bisibility.example",
  projectPublicId: "prj_abcdefghijklmnopqrstuvwx",
  projectName: "Example Site",
  domain: "example.com",
  reportPublicId: "agr_123456789012345678901234",
  completedAt: new Date("2026-12-16T15:00:00Z"),
  pagesCrawled: 42,
  healthScore: 86,
  errors: 3,
  warnings: 5,
  notices: 2,
  overview: {
    groups: [
      {
        rule: "canonical_orphan" as const,
        count: 3,
        previousCount: 1,
        delta: 2,
        changeStatus: "worsened" as const,
        impact: { clicks: 142, impressions: 1800, top10Keywords: 4, aiCitations: 2 },
      },
      { rule: "redirect_3xx" as const, count: 2, previousCount: 2, delta: 0 },
    ],
    fetched: 42,
    blocked: 0,
    unavailable: 0,
    diff: {
      previousReportId: "agr_prev",
      previousCompletedAt: "2026-12-09T15:00:00Z",
      previousHealthScore: 91,
      healthScore: 86,
      healthScoreDelta: -5,
      newErrors: 2,
      resolvedErrors: 0,
      resolvedRules: [],
    },
  },
  context: { kind: "paid" as const },
  unsubscribeProjectConfirmUrl:
    "https://bisibility.example/email/unsubscribe/notifications?token=proj",
  unsubscribeAllConfirmUrl: "https://bisibility.example/email/unsubscribe/notifications?token=all",
};

describe("renderSiteAuditEmail", () => {
  it("renders localized EN regression subject, impact badges, deep-links, and dual unsubscribe without em-dashes", async () => {
    const email = await renderSiteAuditEmail(baseInput);
    expect(email.subject).toContain("example.com");
    expect(email.subject).toContain("Canonical URL has no incoming internal links");
    expect(email.subject).toContain("-5");
    expect(email.html).toContain(
      "https://bisibility.example/app/prj_abcdefghijklmnopqrstuvwx/site-audit?audit=agr_123456789012345678901234&amp;issue=canonical_orphan&amp;severity=error",
    );
    expect(email.html).toContain("142 GSC clicks");
    expect(email.html).toContain("4 Top-10");
    expect(email.html).toContain("2 AI cites");
    expect(email.html).toContain("token=proj");
    expect(email.html).toContain("token=all");
    expect(email.html).toContain('<meta charset="utf-8">');
    expect(email.html).toContain("https://bisibility.example/bisibility-icon-400.png");
    expect(email.html).toContain("color-scheme");
    expect(email.html).toContain("<!--[if mso]>");
    expect(email.html).toContain("prefers-color-scheme:dark");
    expect(email.html).toContain("@media only screen and (max-width:560px)");
    expect(email.html).toContain("#FAFAFA");
    expect(email.html).toContain("#FFFFFF");
    expect(email.html).toContain("#171717");
    expect(email.html).toContain("&middot;");
    expect(email.html).not.toContain("#FCF7ED");
    expect(email.html).not.toContain("#FBF9F4");
    expect(email.html).not.toContain("#F1511C");
    expect(email.html).not.toContain("—");
    expect(email.text).not.toContain("—");
  });

  it("renders localized PL report and escapes project names safely", async () => {
    const email = await renderSiteAuditEmail({
      ...baseInput,
      locale: "pl",
      projectName: '<script>alert("xss")</script>',
      overview: {
        ...baseInput.overview,
        diff: {
          ...baseInput.overview.diff,
          healthScoreDelta: 4,
          newErrors: 0,
          resolvedErrors: 2,
          resolvedRules: [
            { rule: "missing_canonical" as const, severity: "warning" as const, previousCount: 2 },
          ],
        },
      },
      context: { kind: "unverified", limit: 250 },
    });
    expect(email.subject).toContain("Zdrowie strony wzrosło do 86");
    expect(email.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(email.html).not.toContain("<script>alert");
    expect(email.html).toContain("Odblokuj cotygodniowe darmowe audyty");
    expect(email.html).toContain("(2)");
    expect(email.html).not.toContain("—");
  });

  it("renders the 60-day dormancy pause notice email cleanly", async () => {
    const email = await renderSiteAuditPauseEmail({
      locale: "en",
      origin: "https://bisibility.example",
      projectPublicId: baseInput.projectPublicId,
      domain: "example.com",
      unsubscribeProjectConfirmUrl: baseInput.unsubscribeProjectConfirmUrl,
      unsubscribeAllConfirmUrl: baseInput.unsubscribeAllConfirmUrl,
    });
    expect(email.subject).toContain("paused after 60 days");
    expect(email.html).toContain('<meta charset="utf-8">');
    expect(email.html).toContain("https://bisibility.example/bisibility-icon-400.png");
    expect(email.html).toContain("<!--[if mso]>");
    expect(email.html).toContain("Resume weekly audits");
    expect(email.html).not.toContain("#FCF7ED");
    expect(email.html).not.toContain("#F1511C");
    expect(email.html).not.toContain("—");
  });

  it("renders dedicated all-clear card, dark-safe zero classes, and full 100% bar", async () => {
    const steadyBase = {
      ...baseInput,
      pagesCrawled: 128,
      healthScore: 100,
      errors: 0,
      warnings: 0,
      notices: 0,
      overview: {
        groups: [],
        fetched: 128,
        blocked: 0,
        unavailable: 0,
        diff: {
          previousReportId: "agr_prev",
          previousCompletedAt: "2026-12-09T15:00:00Z",
          previousHealthScore: 100,
          healthScore: 100,
          healthScoreDelta: 0,
          newErrors: 0,
          resolvedErrors: 0,
          resolvedRules: [],
        },
      },
    };
    const enEmail = await renderSiteAuditEmail(steadyBase);
    expect(enEmail.html).toContain("All clear");
    expect(enEmail.html).toContain("No errors or warnings were detected in this crawl.");
    expect(enEmail.html).toContain("&#10003;");
    expect(enEmail.html).toContain("e-fg");
    expect(enEmail.html).toContain("e-ok");
    expect(enEmail.html).toContain("e-pill-good");
    expect(enEmail.html).toContain('width="100%"');
    expect(enEmail.html).toMatch(/<td width="100%"[^>]*>&nbsp;<\/td><\/tr>/);
    expect(enEmail.html).not.toContain("Top Issues");
    expect(enEmail.html).not.toContain("View all issues");
    expect(enEmail.text).toContain("All clear: No errors or warnings were detected in this crawl.");

    const plEmail = await renderSiteAuditEmail({ ...steadyBase, locale: "pl" });
    expect(plEmail.html).toContain("Wszystko w porządku");
    expect(plEmail.html).not.toContain("Najważniejsze problemy");
  });

  it("keeps View all issues CTA on all-clear card when notices exist and shows resolved strip on recovery", async () => {
    const withNotices = await renderSiteAuditEmail({
      ...baseInput,
      healthScore: 100,
      errors: 0,
      warnings: 0,
      notices: 2,
      overview: {
        groups: [{ rule: "http_to_https_redirect" as const, count: 2, previousCount: 2, delta: 0 }],
        fetched: 42,
        blocked: 0,
        unavailable: 0,
        diff: {
          previousReportId: "agr_prev",
          previousCompletedAt: "2026-12-09T15:00:00Z",
          previousHealthScore: 94,
          healthScore: 100,
          healthScoreDelta: 6,
          newErrors: 0,
          resolvedErrors: 2,
          resolvedRules: [
            { rule: "missing_canonical" as const, severity: "warning" as const, previousCount: 2 },
          ],
        },
      },
    });
    expect(withNotices.html).toContain("All clear");
    expect(withNotices.html).toContain("View all issues");
    expect(withNotices.html).toContain("-2 resolved errors");
    expect(withNotices.html).toContain("Missing canonical");
    expect(withNotices.html).not.toContain("Top Issues");
  });
});
