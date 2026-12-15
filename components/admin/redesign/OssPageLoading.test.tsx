import { renderWithInstanceAdminMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { ossAdminRoutes } from "@/lib/instance-admin/routes";
import { describe, expect, it } from "vitest";
import { OSS_ADMIN_LOADING_VIEWS } from "./admin-loading-layouts";
import { OssPageLoading } from "./OssPageLoading";

describe("OssPageLoading", () => {
  it("covers every OSS admin route with separated accessible loading status and zero controls", () => {
    const routeViews = ossAdminRoutes.map((route) => route.view);
    for (const view of routeViews) {
      expect(OSS_ADMIN_LOADING_VIEWS).toContain(view);
    }

    for (const view of OSS_ADMIN_LOADING_VIEWS) {
      const { container, getByRole, unmount } = render(<OssPageLoading view={view} />);

      const status = getByRole("status");
      expect(status.textContent?.trim().length).toBeGreaterThan(0);
      expect(status.closest("[aria-busy='true']")).toBeNull();
      expect(status.closest("[aria-hidden='true']")).toBeNull();

      const busy = container.querySelector("[aria-busy='true']");
      expect(busy, `view=${view} should expose aria-busy="true"`).not.toBeNull();
      expect(busy?.getAttribute("aria-hidden")).toBeNull();

      const hidden = container.querySelector("[aria-hidden='true']");
      expect(hidden).not.toBeNull();
      expect(hidden?.className).not.toContain("animate-pulse");

      expect(container.querySelectorAll("button, a, input, select")).toHaveLength(0);
      unmount();
    }
  });

  it("matches settled OSS view structures for Status, Worker, Checks, Notifications, Accounts, Audit, and Tasks", () => {
    const statusRender = render(<OssPageLoading view="Status" />);
    const statusSection = statusRender.container.querySelector("[data-oss-status-skeleton]");
    expect(statusSection?.querySelectorAll(".min-h-\\[104px\\]")).toHaveLength(4);
    statusRender.unmount();

    const workerRender = render(<OssPageLoading view="Worker" />);
    expect(workerRender.container.querySelector("[aria-busy='true'] > div")?.className).toContain(
      "gap-5",
    );
    const workerCards = workerRender.container.querySelectorAll("[data-slot='card']");
    expect(workerCards[0]?.querySelectorAll(".grid.gap-2.py-1")).toHaveLength(9);
    expect(workerCards[1]?.querySelectorAll(".grid.gap-2.py-1")).toHaveLength(6);
    workerRender.unmount();

    const checksRender = render(<OssPageLoading view="Checks" />);
    expect(checksRender.container.querySelector("[aria-busy='true'] > div")?.className).toContain(
      "gap-5",
    );
    expect(checksRender.container.querySelectorAll(".xl\\:grid-cols-7")).toHaveLength(2);
    expect(checksRender.container.querySelectorAll("[data-grid-filler]")).toHaveLength(2);
    expect(checksRender.container.querySelectorAll(".space-y-2 > .h-12")).toHaveLength(2);
    checksRender.unmount();

    const notificationsRender = render(<OssPageLoading view="Notifications" />);
    expect(
      notificationsRender.container.querySelector("[aria-busy='true'] > div")?.className,
    ).toContain("gap-5");
    expect(
      notificationsRender.container.querySelectorAll("[data-density='standard']"),
    ).toHaveLength(1);
    const windows = notificationsRender.container.querySelectorAll(
      "[data-oss-notifications-window]",
    );
    expect(windows).toHaveLength(2);
    expect(windows[0]?.children).toHaveLength(8);
    expect(windows[0]?.parentElement?.className).toContain("rounded-control");
    expect(
      notificationsRender.container.querySelector("[data-oss-notifications-evidence]")?.children,
    ).toHaveLength(4);
    expect(
      notificationsRender.container.querySelector("[data-oss-notifications-evidence]")
        ?.parentElement?.className,
    ).toContain("rounded-control");
    notificationsRender.unmount();

    const accountsRender = render(<OssPageLoading view="Accounts" />);
    const accountsTable = accountsRender.container.querySelector(
      "[data-oss-accounts-table-skeleton] [data-density='standard']",
    );
    expect(accountsTable?.querySelector("[data-skeleton-pagination]")).not.toBeNull();
    const accountsScroll = accountsTable?.querySelector("[data-skeleton-scroll]");
    expect(accountsScroll?.closest("[inert]")).not.toBeNull();
    expect((accountsScroll?.firstElementChild as HTMLElement | null)?.style.minWidth).toBe("848px");
    expect(
      accountsRender.container.querySelector("[data-oss-account-lookup-skeleton]"),
    ).not.toBeNull();
    accountsRender.unmount();

    const auditRender = render(<OssPageLoading view="Audit" />);
    const auditCard = auditRender.container.querySelector("[data-oss-audit-skeleton]");
    expect(auditCard?.querySelector(".overflow-x-auto")?.children).toHaveLength(4);
    expect(auditCard?.querySelector("[data-density='standard']")).not.toBeNull();
    expect(
      (auditCard?.querySelector("[data-skeleton-scroll]")?.firstElementChild as HTMLElement | null)
        ?.style.minWidth,
    ).toBe("916px");
    auditRender.unmount();

    const tasksRender = render(<OssPageLoading view="Tasks" />);
    expect(tasksRender.container.querySelector("[aria-busy='true'] > div")?.className).toContain(
      "gap-5",
    );
    expect(
      tasksRender.container.querySelector("[data-oss-tasks-summary-skeleton]")?.children,
    ).toHaveLength(6);
    expect(
      tasksRender.container.querySelectorAll("[data-oss-tasks-timestamps] .bg-border"),
    ).toHaveLength(8);
    expect(tasksRender.container.querySelector("[data-tasks-safety-note]")).not.toBeNull();
    expect(tasksRender.container.querySelector("[data-oss-tasks-controls]")?.children).toHaveLength(
      4,
    );
    expect(tasksRender.container.querySelector("[data-oss-tasks-batch-limit]")).not.toBeNull();
    expect(tasksRender.container.querySelector("[data-tasks-group-selector]")?.className).toContain(
      "h-8.5",
    );
    expect(
      tasksRender.container.querySelectorAll(
        "[data-density='compact'] .bg-table-header-bg .bg-border",
      ),
    ).toHaveLength(11);
    expect(
      (
        tasksRender.container.querySelector("[data-skeleton-scroll]")
          ?.firstElementChild as HTMLElement | null
      )?.style.minWidth,
    ).toBe("2244px");
    tasksRender.unmount();
  });
});
