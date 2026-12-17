import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import type { ActiveLocale } from "@/i18n/config";
import { capacityNoticeSnapshot, publishCapacityNotice } from "@/lib/capacity/notice-store";
import en from "@/messages/core/en/project-site-audit.json";
import sharedEn from "@/messages/core/en/shared.json";
import pl from "@/messages/core/pl/project-site-audit.json";
import sharedPl from "@/messages/core/pl/shared.json";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SiteAuditWorkspace } from "./SiteAuditWorkspace";
import { auditFixture, failedAuditFixture } from "./story-fixtures";

const run = vi.fn(async () => auditFixture);
const props = {
  domain: "acme.com",
  projectId: "prj_demo",
  canRun: true,
  initial: null,
  history: [],
  runAction: run,
  readAction: async () => auditFixture,
};
const wrap = (locale: ActiveLocale = "en", overrides = {}) =>
  render(
    <FeatureMessagesProvider
      locale={locale}
      messages={locale === "pl" ? { ...sharedPl, ...pl } : { ...sharedEn, ...en }}
      timeZone="UTC"
    >
      <SiteAuditWorkspace {...props} {...overrides} />
    </FeatureMessagesProvider>,
  );
function openPages(locale: ActiveLocale = "en") {
  fireEvent.click(screen.getByRole("tab", { name: locale === "pl" ? "Strony" : "Pages" }));
}
describe("site audit workspace", () => {
  it("uses full-run issue totals and opens the evidence for an affected URL", async () => {
    const finding = { page: auditFixture.result.pages[1], brokenLinks: [] };
    const overview = vi.fn(async () => ({
      groups: [{ rule: "missing_description" as const, count: 17 }],
      fetched: 25,
      unavailable: 2,
      blocked: 1,
    }));
    const pages = vi.fn(async () => ({ pages: [finding], next: null }));
    wrap("en", { initial: auditFixture, issueActions: { overview, pages } });
    expect(screen.getByRole("tab", { name: "Issues" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(await screen.findByRole("button", { name: "Affected URLs (17)" }));
    const drawer = await screen.findByRole("dialog", { name: "Missing meta descriptions" });
    fireEvent.click(await within(drawer).findByRole("button", { name: "Page details" }));
    expect(within(drawer).getByText("Meta description is missing.")).toBeTruthy();
    expect(within(drawer).getByRole("link", { name: "Open source page" })).toHaveAttribute(
      "href",
      finding.page.finalUrl,
    );
    expect(pages).toHaveBeenCalledWith({
      after: 0,
      issue: "missing_description",
      projectId: "prj_demo",
      reportId: auditFixture.id,
      expectedAt: auditFixture.result.completedAt,
    });
  });
  it("accepts a catalog-sized crawl above the legacy page ceiling", async () => {
    const action = vi.fn(async () => auditFixture);
    wrap("en", { runAction: action, maxPages: 5000, workerEnabled: true });
    fireEvent.change(screen.getByLabelText("Pages to check"), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "Run audit" }));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({ projectId: "prj_demo", maxPages: 120 }),
    );
  });
  it("publishes structured start and resume denials without a generic error or success refresh", async () => {
    const denial = {
      ok: false,
      capacityFailure: {
        code: "plan_limit_reached",
        message: "Capacity reached",
        details: {
          dimension: "concurrentCrawls",
          limit: 1,
          used: 1,
          requested: 1,
          scope: "account",
        },
      },
    };
    const action = vi.fn(async () => denial);
    const readAction = vi.fn();
    const saved = {
      ...auditFixture,
      run: {
        state: "cancelled",
        stopReason: "cancelled",
        pagesCrawled: 1,
        budgetPages: 5000,
        requests: 1,
        startedAt: null,
        completedAt: null,
      },
    };
    wrap("en", {
      runAction: action,
      resumeAction: action,
      readAction,
      workerEnabled: true,
      initial: saved,
    });
    fireEvent.click(screen.getByRole("button", { name: "New audit" }));
    fireEvent.click(screen.getByRole("button", { name: "Run audit" }));
    await waitFor(() =>
      expect(capacityNoticeSnapshot()?.details?.dimension).toBe("concurrentCrawls"),
    );
    publishCapacityNotice(null);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "New audit" })).getByRole("button", {
        name: "Close drawer",
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Resume audit" }));
    await waitFor(() =>
      expect(capacityNoticeSnapshot()?.details?.dimension).toBe("concurrentCrawls"),
    );
    expect(screen.queryByText(en.projectSiteAudit.errorRun)).toBeNull();
    expect(readAction).not.toHaveBeenCalled();
    publishCapacityNotice(null);
  });
  it("leaves the page title to the shared shell", () => {
    wrap();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByText(/Check HTTP, metadata/)).toBeTruthy();
  });
  it("shows an unavailable fetch as unknown, not measured zeros or noindex", async () => {
    wrap("en", { initial: failedAuditFixture });
    openPages();
    expect(screen.getByText(/0 pages fetched · 1 not fetched/)).toBeTruthy();
    expect(screen.getByText(/Incomplete audit: some pages or robots.txt/)).toBeTruthy();
    expect(screen.getByText("Unknown")).toBeTruthy();
    expect(screen.getByText("Not measured")).toBeTruthy();
    expect(screen.queryByText(/0 ms|0 H1|Partial crawl: finished|pages checked/)).toBeNull();
    expect(screen.queryByText("No")).toBeNull();
    expect(screen.queryByText("No title")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Page details" }));
    const dialog = await screen.findByRole("dialog", { name: "Page details" });
    expect(dialog.textContent).toContain("The public hostname could not be resolved.");
    expect(dialog.textContent).not.toContain("No directive");
    expect(dialog.textContent).not.toContain("Missing");
  });
  it("keeps real zero measurements and a measured noindex result", () => {
    const fixture = structuredClone(auditFixture);
    fixture.result.pages = [{ ...fixture.result.pages[1], responseTimeMs: 0, indexable: false }];
    wrap("en", { initial: fixture });
    openPages();
    expect(screen.getByText("0 ms · 0 H1")).toBeTruthy();
    expect(screen.getByText("No")).toBeTruthy();
  });
  it("localizes safe failure reasons and hides raw details in old saved reports", () => {
    const fixture = structuredClone(failedAuditFixture);
    fixture.result.pages[0].issues[0].message =
      "getaddrinfo ENOTFOUND secret-value.internal.example.com";
    const { container } = wrap("pl", { initial: fixture });
    openPages("pl");
    expect(screen.getByText(pl.projectSiteAudit.fetchReasons.dns)).toBeTruthy();
    expect(screen.getByText("Nieznana")).toBeTruthy();
    expect(container.textContent).not.toContain("secret-value");
  });
  it("runs the form and shows real returned URL issues", async () => {
    wrap();
    fireEvent.click(screen.getByRole("button", { name: "Run audit" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Pages" }));
    await screen.findByText("Meta description is missing.", {}, { timeout: 10_000 });
    expect(run).toHaveBeenCalledWith({ projectId: "prj_demo", maxPages: 10 });
    expect(screen.getByText("Meta description is missing.")).toBeTruthy();
  });
  it("shows safe localized errors without leaking server exception messages", async () => {
    const action = vi
      .fn()
      .mockRejectedValue(new Error("Site audit rate limit reached. Internal reset key"));
    wrap("pl", { runAction: action });
    fireEvent.click(screen.getByRole("button", { name: "Uruchom audyt" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(pl.projectSiteAudit.errorRun),
    );
    expect(screen.queryByText(/Internal reset key/)).toBeNull();
  });
  it("blocks invalid limits before the action", async () => {
    const action = vi.fn();
    wrap("en", { runAction: action });
    fireEvent.change(screen.getByLabelText("Pages to check"), { target: { value: "16" } });
    const form = screen.getByRole("button", { name: "Run audit" }).closest("form");
    if (!form) throw new Error("Audit form missing");
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(action).not.toHaveBeenCalled();
  });
  it("disables writes for viewers while allowing saved results", () => {
    wrap("en", { canRun: false, initial: auditFixture });
    expect(screen.getByRole("button", { name: "New audit" })).toHaveProperty("disabled", true);
    openPages();
    expect(screen.getByText("URL issues")).toBeTruthy();
  });
  it("preserves unknown issue messages without accepting arbitrary translation paths", () => {
    const fixture = structuredClone(auditFixture);
    fixture.result.pages[0].issues = [
      { code: "unknown.future_code", severity: "info", message: "Future issue details" },
    ];
    wrap("en", { initial: fixture });
    expect(screen.getByText("Other findings")).toBeTruthy();
    expect(screen.queryByText("No issues found on the pages checked.")).toBeNull();
    openPages();
    expect(screen.getByText("Future issue details")).toBeTruthy();
  });
  it("uses the shared table and opens every page issue and metadata in the details drawer", async () => {
    const fixture = structuredClone(auditFixture);
    fixture.result.pages[0].issues = [
      { code: "missing_title", severity: "warning", message: "Title is missing." },
      { code: "missing_description", severity: "warning", message: "Meta description is missing." },
      { code: "noindex", severity: "info", message: "Robots directives disallow indexing." },
    ];
    const { container } = wrap("en", { initial: fixture });
    openPages();
    expect(screen.getByRole("table", { name: "URL issues" })).toBeTruthy();
    expect(container.querySelector("table")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Page details" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Page details" });
    expect(dialog.textContent).toContain("Robots directives disallow indexing.");
    expect(dialog.textContent).toContain("Monitor the keywords that matter to your business.");
  });
  it("localizes controls and parsed issue messages in Polish", () => {
    wrap("pl", { initial: auditFixture });
    expect(screen.getByRole("button", { name: "Nowy audyt" })).toBeTruthy();
    openPages("pl");
    expect(screen.getByText("Brak opisu meta.")).toBeTruthy();
    expect(screen.getByText("0 nagłówków H1; oczekiwany jeden.")).toBeTruthy();
  });
  it("shows worker progress and lets a writer cancel the active audit", async () => {
    const active = {
      ...structuredClone(auditFixture),
      run: {
        state: "running",
        stopReason: null,
        pagesCrawled: 2,
        budgetPages: 15,
        requests: 3,
        startedAt: null,
        completedAt: null,
      },
    };
    const cancelled = {
      ...active,
      run: { ...active.run, state: "cancelled", stopReason: "cancelled" },
    };
    const cancelAction = vi.fn(async () => cancelled.run);
    const readAction = vi.fn(async () => cancelled);
    wrap("en", { domain: "example.com", initial: active, cancelAction, readAction });
    expect(screen.getByText(/Running.*2.*15/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel audit" }));
    await waitFor(() => expect(screen.getByText(/Cancelled.*2.*15/)).toBeTruthy());
    expect(screen.queryByText(/reached its time limit/)).toBeNull();
    expect(cancelAction).toHaveBeenCalledWith({ projectId: "prj_demo", reportId: active.id });
  });
  it("keeps readable history accessible when the latest report cannot open", () => {
    wrap("en", {
      initial: null,
      history: [{ id: auditFixture.id, title: "Prior audit", createdAt: auditFixture.createdAt }],
    });
    expect(screen.getByRole("button", { name: "Audit history" })).toBeEnabled();
  });
  it("does not offer cancellation to a read-only viewer", () => {
    const active = {
      ...structuredClone(auditFixture),
      run: {
        state: "running",
        stopReason: null,
        pagesCrawled: 2,
        budgetPages: 15,
        requests: 3,
        startedAt: null,
        completedAt: null,
      },
    };
    wrap("en", { domain: "example.com", canRun: false, initial: active, cancelAction: vi.fn() });
    expect(screen.queryByRole("button", { name: "Cancel audit" })).toBeNull();
  });
  it("links an unverified crawl stop to domain verification", () => {
    const stopped = {
      ...structuredClone(auditFixture),
      run: {
        state: "stopped",
        stopReason: "unverified_cap",
        pagesCrawled: 500,
        budgetPages: 500,
        requests: 500,
        startedAt: null,
        completedAt: "2026-10-02T10:00:02.000Z",
      },
    };
    wrap("en", { initial: stopped });
    expect(
      screen.getByRole("link", { name: "Verify this domain to crawl more pages." }),
    ).toHaveAttribute("href", "/app/prj_demo/settings/general");
  });
  describe("recheck result arrival", () => {
    const resolved = {
      state: "resolved" as const,
      result: {
        state: "fixed" as const,
        checkedAt: auditFixture.result.completedAt,
        observedStatus: 200,
        targets: [],
      },
    };
    const issueActions = (recheck: {
      read: () => Promise<typeof resolved | null>;
      start: () => Promise<typeof resolved>;
    }) => ({
      overview: async () => ({
        groups: [{ rule: "missing_description" as const, count: 1 }],
        fetched: 2,
        unavailable: 0,
        blocked: 0,
      }),
      pages: async () => ({
        pages: [{ page: auditFixture.result.pages[1], brokenLinks: [] }],
        next: null,
      }),
      recheck,
    });
    async function openDetails() {
      fireEvent.click(await screen.findByRole("button", { name: "Affected URLs (1)" }));
      const drawer = await screen.findByRole("dialog", { name: "Missing meta descriptions" });
      fireEvent.click(await within(drawer).findByRole("button", { name: "Page details" }));
      return drawer;
    }
    it("shows a stored result without an entrance", async () => {
      wrap("en", {
        initial: auditFixture,
        issueActions: issueActions({ read: async () => resolved, start: async () => resolved }),
      });
      const drawer = await openDetails();
      const status = (await within(drawer).findByText("Fix verified")).parentElement;
      expect(status).toHaveAttribute("role", "status");
      expect(status).not.toHaveClass("starting:opacity-0");
    });
    it("fades in a watched result once and keeps it through an unchanged read", async () => {
      let stored: typeof resolved | null = null;
      const read = vi.fn(async () => (stored ? { ...stored } : null));
      const start = vi.fn(async () => {
        stored = resolved;
        return resolved;
      });
      wrap("en", { initial: auditFixture, issueActions: issueActions({ read, start }) });
      const drawer = await openDetails();
      fireEvent.click(await within(drawer).findByRole("button", { name: "Recheck" }));
      const status = (await within(drawer).findByText("Fix verified")).parentElement;
      expect(status).toHaveAttribute("role", "status");
      expect(status).toHaveClass(
        "transition-opacity",
        "duration-[var(--motion-tooltip)]",
        "ease-[var(--ease-out)]",
        "starting:opacity-0",
        "motion-reduce:transition-none",
      );
      await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(within(drawer).getByText("Fix verified").parentElement).toBe(status),
      );
      expect(within(drawer).getByRole("button", { name: "Recheck" })).toBeEnabled();
    });
    it("keeps focus on the pending recheck button and ignores another activation", async () => {
      let finish = (_value: typeof resolved) => {};
      const call = new Promise<typeof resolved>((resolve) => {
        finish = resolve;
      });
      const start = vi.fn(() => call);
      wrap("en", {
        initial: auditFixture,
        issueActions: issueActions({ read: async () => null, start }),
      });
      const drawer = await openDetails();
      const button = await within(drawer).findByRole("button", { name: "Recheck" });
      await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
      button.focus();
      fireEvent.click(button);
      await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
      fireEvent.click(button);
      expect(button).toHaveFocus();
      expect(start).toHaveBeenCalledTimes(1);
      finish(resolved);
      await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
      expect(button).toHaveFocus();
    });

    it("filters issues by severity/search and links audited URLs to Pages Registry", async () => {
      wrap("en", { initial: auditFixture });
      fireEvent.click(screen.getByRole("button", { name: "Errors (0)" }));
      expect(screen.getByText("No issues match the current filter.")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Warnings (2)" }));
      expect(screen.getByText("Missing meta descriptions")).toBeInTheDocument();
      expect(screen.getByText("Unexpected H1 count")).toBeInTheDocument();

      const searchInput = screen.getByRole("searchbox", { name: "Filter issues or URLs…" });
      fireEvent.change(searchInput, { target: { value: "pricing" } });
      expect(screen.getByText("Missing meta descriptions")).toBeInTheDocument();

      fireEvent.click(screen.getAllByRole("button", { name: /Affected URLs/ })[0]);
      const pagesLink = await screen.findByRole("link", { name: "Open in Pages" });
      expect(pagesLink).toHaveAttribute("href", "/app/prj_demo/pages?q=%2Fpricing");
      fireEvent.click(screen.getByRole("button", { name: "Close drawer" }));

      openPages("en");
      const pageSearch = screen.getByRole("searchbox", { name: "Filter URLs…" });
      fireEvent.change(pageSearch, { target: { value: "pricing" } });
      expect(screen.getAllByRole("button", { name: "Page details" })).toHaveLength(1);
    });

    it("shows the crawl page limit, clamps scheduled limit when active, and links to projects", () => {
      wrap("en", {
        initial: auditFixture,
        maxPages: 15,
        schedule: { cadence: "weekly", maxPages: 250 },
      });
      expect(screen.getByText("Limit: 10 pages")).toBeInTheDocument();
      const scheduleLink = screen.getByRole("link", {
        name: "Schedule: Weekly · Limit: 15 pages",
      });
      expect(scheduleLink).toHaveAttribute("href", "/app/projects");
    });

    it("omits scheduled limit when cadence is off", () => {
      wrap("en", {
        initial: auditFixture,
        maxPages: 15,
        schedule: { cadence: "off", maxPages: 250 },
      });
      expect(screen.getByText("Limit: 10 pages")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Schedule: Off" })).toHaveAttribute(
        "href",
        "/app/projects",
      );
    });

    it("forwards server-side urlQuery and onlyWithIssues filters to pagesAction", async () => {
      const pagesAction = vi.fn(async () => ({
        affectedPagesCount: 19,
        pages: auditFixture.result.pages,
        next: null,
      }));
      const withRun = {
        ...auditFixture,
        run: {
          budgetPages: 15,
          completedAt: auditFixture.result.completedAt,
          pagesCrawled: 42,
          requests: 42,
          startedAt: auditFixture.result.startedAt,
          state: "completed",
          stopReason: "finished",
        },
      };
      wrap("en", { initial: withRun, pagesAction });
      openPages("en");
      await waitFor(() =>
        expect(pagesAction).toHaveBeenCalledWith({
          after: 0,
          projectId: "prj_demo",
          reportId: auditFixture.id,
        }),
      );
      expect(await screen.findByRole("button", { name: "All URLs (42)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Only with issues (19)" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Only with issues (19)" }));
      await waitFor(() =>
        expect(pagesAction).toHaveBeenCalledWith({
          after: 0,
          onlyWithIssues: true,
          projectId: "prj_demo",
          reportId: auditFixture.id,
        }),
      );

      fireEvent.change(screen.getByRole("searchbox", { name: "Filter URLs…" }), {
        target: { value: "pricing" },
      });
      await waitFor(() =>
        expect(pagesAction).toHaveBeenCalledWith({
          after: 0,
          onlyWithIssues: true,
          projectId: "prj_demo",
          reportId: auditFixture.id,
          urlQuery: "pricing",
        }),
      );
    });

    it("aligns All URLs and Only with issues counters to the active urlQuery scope", async () => {
      const pagesAction = vi.fn(async (input: { urlQuery?: string }) =>
        input.urlQuery === "pricing"
          ? {
              affectedPagesCount: 2,
              matchingPagesCount: 5,
              pages: auditFixture.result.pages,
              next: null,
            }
          : {
              affectedPagesCount: 19,
              matchingPagesCount: 42,
              pages: auditFixture.result.pages,
              next: null,
            },
      );
      const withRun = {
        ...auditFixture,
        run: {
          budgetPages: 15,
          completedAt: auditFixture.result.completedAt,
          pagesCrawled: 42,
          requests: 42,
          startedAt: auditFixture.result.startedAt,
          state: "completed",
          stopReason: "finished",
        },
      };
      wrap("en", { initial: withRun, pagesAction });
      openPages("en");
      expect(await screen.findByRole("button", { name: "All URLs (42)" })).toBeInTheDocument();

      fireEvent.change(screen.getByRole("searchbox", { name: "Filter URLs…" }), {
        target: { value: "pricing" },
      });
      expect(await screen.findByRole("button", { name: "All URLs (5)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Only with issues (2)" })).toBeInTheDocument();
    });

    it("scopes All URLs and Only with issues counters to urlQuery for reports without a run", async () => {
      const reportWithoutRun = {
        ...auditFixture,
        result: {
          ...auditFixture.result,
          summary: {
            ...auditFixture.result.summary,
            pages: 1000,
          },
        },
        run: undefined,
      };
      wrap("en", { initial: reportWithoutRun });
      openPages("en");

      expect(screen.getByRole("button", { name: "All URLs (1,000)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Only with issues (1)" })).toBeInTheDocument();

      fireEvent.change(screen.getByRole("searchbox", { name: "Filter URLs…" }), {
        target: { value: "pricing" },
      });

      expect(await screen.findByRole("button", { name: "All URLs (1)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Only with issues (1)" })).toBeInTheDocument();

      fireEvent.change(screen.getByRole("searchbox", { name: "Filter URLs…" }), {
        target: { value: "missing-url" },
      });

      expect(await screen.findByRole("button", { name: "All URLs (0)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Only with issues (0)" })).toBeInTheDocument();
    });
  });

  it("auto-opens linked issue drawer and renders diff/impact badges and health trend", async () => {
    const overview = vi.fn(async () => ({
      groups: [
        {
          rule: "canonical_orphan" as const,
          count: 3,
          previousCount: 1,
          delta: 2,
          changeStatus: "worsened" as const,
          impact: { clicks: 84, impressions: 900, top10Keywords: 2, aiCitations: 1 },
        },
      ],
      fetched: 25,
      blocked: 0,
      unavailable: 0,
      diff: {
        previousReportId: "agr_prev",
        previousCompletedAt: "2026-12-09T10:00:00Z",
        previousHealthScore: 92,
        healthScore: 88,
        healthScoreDelta: -4,
        newErrors: 2,
        resolvedErrors: 1,
        resolvedRules: [
          { rule: "http_5xx" as const, severity: "error" as const, previousCount: 1 },
        ],
      },
    }));
    const pages = vi.fn(async () => ({ pages: [], next: null }));
    wrap("en", {
      initial: auditFixture,
      issueActions: { overview, pages },
      initialIssue: "canonical_orphan",
      initialSeverity: "error",
      healthTrend: [
        { capturedAt: "2026-12-09T10:00:00Z", healthScore: 92 },
        { capturedAt: "2026-12-16T10:00:00Z", healthScore: 88 },
      ],
    });
    expect(screen.getByRole("img", { name: "Health Score history" })).toBeInTheDocument();
    expect(screen.getByText("-4")).toBeInTheDocument();
    expect(
      await screen.findByRole("dialog", { name: "Canonical URL has no incoming internal links" }),
    ).toBeInTheDocument();
    expect(screen.getByText("84 GSC clicks")).toBeInTheDocument();
    expect(screen.getByText("2 Top-10")).toBeInTheDocument();
    expect(screen.getByText("1 AI cites")).toBeInTheDocument();
  });
});
