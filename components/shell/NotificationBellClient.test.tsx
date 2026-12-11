import { renderWithShellMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { NotificationFeed, NotificationFeedItem } from "@/lib/queries/notifications";
import { dateFromFrozenNow, isoFromFrozenNow } from "@/tests/clock";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationBellClient } from "./NotificationBellClient";

const mocks = vi.hoisted(() => ({
  notifications: null as NotificationFeed | null,
  showToast: vi.fn(),
  status: "live" as "live" | "offline" | "syncing",
}));
vi.mock("@/components/ui/toast-context", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));
const preventNavigation = (event: Event) => event.preventDefault();
vi.mock("@/lib/notifications/useNotificationStream", () => ({
  useNotificationStream: (feed: NotificationFeed) => ({ feed, status: mocks.status }),
}));
vi.mock("@/lib/realtime/useAppRealtime", () => ({
  useAppRealtime: () => ({ notifications: mocks.notifications, operations: [], status: "live" }),
}));

const checkFailedItem: NotificationFeedItem = {
  body: "rank tracker: rank data provider unavailable",
  createdAt: isoFromFrozenNow({ hours: 12 }),
  href: "/app/prj_1/rank-tracker?tab=checks&run=check_abcdefghijklmnopqrstuvwx",
  id: "ntf_checkfailedabcdefghijklmnopqrs",
  meta: "rank tracker on example.com",
  payload: null,
  projectId: "prj_abcdefghijklmnopqrstuvwx",
  readAt: null,
  time: "now",
  title: "Rank check failed",
  type: "check_failed",
};

const feed: NotificationFeed = {
  items: [
    {
      body: null,
      createdAt: isoFromFrozenNow({ hours: 13 }),
      href: "/app/overview",
      id: "ntf_abcdefghijklmnopqrstuvwx",
      meta: "Project",
      payload: null,
      projectId: "prj_abcdefghijklmnopqrstuvwx",
      readAt: null,
      time: "now",
      title: "Import complete",
      type: "import_done",
    },
    {
      body: null,
      createdAt: isoFromFrozenNow({ hours: -11 }),
      href: "/app/overview",
      id: "ntf_bbcdefghijklmnopqrstuvwx",
      meta: "System",
      payload: null,
      projectId: null,
      readAt: isoFromFrozenNow({ hours: -10 }),
      time: "1d",
      title: "Maintenance",
      type: "system",
    },
  ],
  unreadCount: 1,
};

describe("NotificationBellClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.notifications = null;
    mocks.status = "live";
    document.addEventListener("click", preventNavigation);
  });

  afterEach(() => document.removeEventListener("click", preventNavigation));

  it("uses the borderless 36px header control styling and opens the notification popover", async () => {
    const markOne = vi.fn(async () => ({ updated: 1 }));
    render(
      <NotificationBellClient
        feed={feed}
        markAllNotificationsRead={vi.fn(async () => ({ updated: 1 }))}
        markNotificationRead={markOne}
        projectRef="prj_1"
        refreshNotificationFeed={vi.fn(async () => feed)}
      />,
    );
    const bell = screen.getByRole("button", { name: "Notifications" });
    expect(bell).toHaveTextContent("1");
    expect(screen.getByText("1")).toHaveClass("font-sans", "tabular-nums");
    expect(screen.getByText("1")).not.toHaveClass("font-mono");
    expect(bell).toHaveClass("h-9", "w-9", "p-0", "text-fg-muted", "transition-colors");
    expect(bell).not.toHaveClass("border", "border-border-control", "bg-bg-elev");
    fireEvent.click(bell);
    expect(bell).toHaveClass("bg-bg-sunken");
    expect(screen.getByText("Notifications")).toBeInTheDocument();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /Import complete/ }));
    await waitFor(() =>
      expect(markOne).toHaveBeenCalledWith({
        notificationId: "ntf_abcdefghijklmnopqrstuvwx",
      }),
    );
  });

  it("previews only the four most recent visible notifications and opens the full panel on click", async () => {
    const collectedFeed = {
      items: [
        ...feed.items,
        checkFailedItem,
        {
          ...checkFailedItem,
          id: "ntf_withdrawn",
          title: "Withdrawn notification",
          createdAt: isoFromFrozenNow({ hours: 17 }),
          withdrawnAt: isoFromFrozenNow({ hours: 18 }),
        },
        {
          ...checkFailedItem,
          id: "ntf_summary",
          title: "Original summary title",
          type: "manual_run_summary",
          createdAt: isoFromFrozenNow({ hours: 16 }),
          readAt: isoFromFrozenNow({ hours: 17 }),
          payload: { counts: { up: 2 }, linkedIncidentIds: ["incident"] },
        },
        {
          ...checkFailedItem,
          id: "ntf_system",
          title: "System update",
          type: "system",
          createdAt: isoFromFrozenNow({ hours: 15 }),
        },
      ],
      unreadCount: 4,
    } satisfies NotificationFeed;
    const save = vi.fn(async () => ({ updated: 1 }));
    const refresh = vi.fn(async () => collectedFeed);
    mocks.notifications = collectedFeed;
    render(
      <>
        <button type="button">Outside the bell</button>
        <NotificationBellClient
          feed={feed}
          markAllNotificationsRead={save}
          markNotificationRead={save}
          projectRef="prj_1"
          refreshNotificationFeed={refresh}
        />
      </>,
    );
    const bell = screen.getByRole("button", { name: "Notifications" });
    const outside = screen.getByRole("button", { name: "Outside the bell" });
    act(() => bell.focus());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => outside.focus());
    fireEvent.pointerMove(bell, { pointerType: "mouse", buttons: 0 });

    const preview = within(await screen.findByRole("tooltip"));
    expect(outside).toHaveFocus();
    expect(bell).toHaveTextContent("3");
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(preview.getByText("Manual check summary")).toBeVisible();
    expect(preview.getByText("2 up, 1 linked incident")).toBeVisible();
    expect(preview.getByText("System update")).toBeVisible();
    expect(preview.getByText("Import complete")).toBeVisible();
    expect(preview.getByText("Rank check failed")).toBeVisible();
    expect(preview.queryByText("Maintenance")).not.toBeInTheDocument();
    expect(preview.queryByText("Withdrawn notification")).not.toBeInTheDocument();
    expect(preview.queryAllByRole("link")).toHaveLength(0);
    expect(preview.queryAllByRole("button")).toHaveLength(0);
    fireEvent.click(preview.getByText("Manual check summary"));
    expect(save).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();

    fireEvent.click(bell, { detail: 1 });
    expect(screen.queryByRole("tooltip", { hidden: true })).not.toBeInTheDocument();
    const panel = within(screen.getByRole("dialog"));
    expect(panel.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
    expect(panel.getByRole("tab", { name: "Incidents" })).toBeVisible();
    expect(panel.getByRole("link", { name: /Maintenance/ })).toBeVisible();
    expect(panel.getByRole("link", { name: "View incident" })).toBeVisible();
    expect(panel.getByRole("button", { name: "Mark all read" })).toBeEnabled();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(bell).toHaveFocus());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows the existing empty copy on hover when the collected feed has only withdrawn rows", async () => {
    render(
      <NotificationBellClient
        feed={{
          items: [{ ...checkFailedItem, withdrawnAt: isoFromFrozenNow({ hours: 13 }) }],
          unreadCount: 1,
        }}
        markAllNotificationsRead={vi.fn(async () => ({ updated: 0 }))}
        markNotificationRead={vi.fn(async () => ({ updated: 0 }))}
        projectRef="prj_1"
        refreshNotificationFeed={vi.fn(async () => feed)}
      />,
    );
    fireEvent.pointerMove(screen.getByRole("button", { name: "Notifications" }), {
      pointerType: "mouse",
      buttons: 0,
    });
    expect(await screen.findByRole("tooltip")).toHaveTextContent("No notifications");
  });

  it("marks all notifications read and renders offline state", async () => {
    vi.setSystemTime(dateFromFrozenNow({ hours: 14 }));
    mocks.status = "offline";
    const markAll = vi.fn(async () => ({ updated: 1 }));
    render(
      <NotificationBellClient
        defaultOpen
        feed={feed}
        markAllNotificationsRead={markAll}
        markNotificationRead={vi.fn(async () => ({ updated: 1 }))}
        projectRef="prj_1"
        refreshNotificationFeed={vi.fn(async () => feed)}
      />,
    );
    expect(screen.queryByText("Offline")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(markAll).toHaveBeenCalledOnce());
    expect(screen.getByRole("button", { name: "Mark all read" })).toBeDisabled();
  });

  it.each(["one", "all"] as const)(
    "restores unread state and allows retry when marking %s fails",
    async (scope) => {
      vi.setSystemTime(dateFromFrozenNow({ hours: 14 }));
      const save = vi
        .fn()
        .mockRejectedValueOnce(new Error("Server Action was not found on the server."))
        .mockResolvedValue({ updated: 1 });
      render(
        <NotificationBellClient
          defaultOpen
          feed={feed}
          markAllNotificationsRead={save}
          markNotificationRead={save}
          projectRef="prj_1"
          refreshNotificationFeed={vi.fn(async () => feed)}
        />,
      );
      const control = () =>
        scope === "all"
          ? screen.getByRole("button", { name: "Mark all read" })
          : screen.getByRole("link", { name: /Import complete/ });
      fireEvent.click(control());
      await waitFor(() =>
        expect(mocks.showToast).toHaveBeenCalledWith(
          "Could not mark notifications as read. Please try again.",
          { severity: "error" },
        ),
      );
      expect(screen.getByRole("button", { name: "Notifications", hidden: true })).toHaveTextContent(
        "1",
      );
      if (scope === "one") fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Mark all read" })).toBeEnabled(),
      );
      fireEvent.click(control());
      await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Notifications", hidden: true }),
        ).not.toHaveTextContent("1"),
      );
    },
  );

  it("keeps Mark all read pending until the write finishes", async () => {
    let resolve!: (value: { updated: number }) => void;
    const save = vi.fn(
      () =>
        new Promise<{ updated: number }>((done) => {
          resolve = done;
        }),
    );
    const props = {
      defaultOpen: true,
      feed,
      markAllNotificationsRead: save,
      markNotificationRead: save,
      projectRef: "prj_1",
      refreshNotificationFeed: vi.fn(async () => feed),
    };
    const { rerender } = render(<NotificationBellClient {...props} />);
    fireEvent.click(screen.getByRole("link", { name: /Import complete/ }));
    mocks.notifications = { items: [...feed.items, checkFailedItem], unreadCount: 2 };
    rerender(<NotificationBellClient {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByRole("button", { name: "Mark all read" })).toBeDisabled();
    resolve({ updated: 1 });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Mark all read" })).toBeEnabled(),
    );
  });

  it("uses the app-wide realtime notification feed for stream transport", () => {
    mocks.notifications = { items: [], unreadCount: 3 };

    render(
      <NotificationBellClient
        feed={feed}
        markAllNotificationsRead={vi.fn(async () => ({ updated: 0 }))}
        markNotificationRead={vi.fn(async () => ({ updated: 0 }))}
        projectRef="prj_1"
        refreshNotificationFeed={vi.fn(async () => feed)}
      />,
    );

    expect(screen.getByRole("button", { name: "Notifications" })).toHaveTextContent("3");
  });

  it("renders a check_failed row with the reason body and a checks href targeting the run", async () => {
    render(
      <NotificationBellClient
        defaultOpen
        feed={{ items: [checkFailedItem], unreadCount: 1 }}
        markAllNotificationsRead={vi.fn(async () => ({ updated: 0 }))}
        markNotificationRead={vi.fn(async () => ({ updated: 1 }))}
        projectRef="prj_1"
        refreshNotificationFeed={vi.fn(async () => ({ items: [checkFailedItem], unreadCount: 1 }))}
      />,
    );

    const row = screen.getByRole("link", { name: /Rank check failed/ });
    expect(row).toHaveAttribute(
      "href",
      "/app/prj_1/rank-tracker?tab=checks&run=check_abcdefghijklmnopqrstuvwx",
    );
    const detail = screen.getByText("rank tracker: rank data provider unavailable");
    expect(detail).toHaveClass("font-sans");
    expect(detail).not.toHaveClass("font-mono");
    expect(screen.getByText("now")).toHaveClass("font-sans", "tabular-nums");
    expect(screen.getByText("now")).not.toHaveClass("font-mono");
    expect(screen.queryByText("rank tracker on example.com")).not.toBeInTheDocument();
  });

  it("renders an empty syncing feed without an audit-log footer", () => {
    mocks.status = "syncing";
    render(
      <NotificationBellClient
        defaultOpen
        feed={{ items: [], unreadCount: 0 }}
        markAllNotificationsRead={vi.fn(async () => ({ updated: 0 }))}
        markNotificationRead={vi.fn(async () => ({ updated: 0 }))}
        projectRef="prj_1"
        refreshNotificationFeed={vi.fn(async () => ({ items: [], unreadCount: 0 }))}
      />,
    );
    expect(screen.queryByText("Syncing")).not.toBeInTheDocument();
    expect(screen.getByText("No notifications")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all read" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: /View audit log/ })).not.toBeInTheDocument();
  });

  it("renders the project name label when showProjectName is enabled", () => {
    render(
      <NotificationBellClient
        defaultOpen
        feed={{
          items: [{ ...checkFailedItem, projectName: "Acme Store" }],
          unreadCount: 1,
        }}
        markAllNotificationsRead={vi.fn(async () => ({ updated: 0 }))}
        markNotificationRead={vi.fn(async () => ({ updated: 1 }))}
        projectRef="prj_1"
        refreshNotificationFeed={vi.fn(async () => ({ items: [], unreadCount: 0 }))}
        showProjectName
        transport="polling"
      />,
    );

    expect(screen.getByText("Acme Store")).toBeInTheDocument();
  });
});
