import { describe, expect, it } from "vitest";
import { ALL_PROJECTS_NOTIFICATION_SCOPE, notificationFeedWhere } from "./scope";

describe("notificationFeedWhere", () => {
  it("scopes to personal account notifications when activeProjectId is null", () => {
    expect(notificationFeedWhere("user_1", null)).toEqual({
      legacyProjectQuarantinedAt: null,
      projectId: null,
      userId: "user_1",
      withdrawnAt: null,
    });
  });

  it("scopes to account and active project notifications for a single project", () => {
    expect(notificationFeedWhere("user_1", "proj_internal_1", "unread")).toEqual({
      OR: [{ projectId: null }, { projectId: "proj_internal_1" }],
      legacyProjectQuarantinedAt: null,
      readAt: null,
      userId: "user_1",
      withdrawnAt: null,
    });
  });

  it("scopes across all projects owned or joined by the user in all-projects mode", () => {
    expect(notificationFeedWhere("user_1", ALL_PROJECTS_NOTIFICATION_SCOPE, "read")).toEqual({
      OR: [
        { projectId: null },
        { project: { OR: [{ ownerId: "user_1" }, { members: { some: { userId: "user_1" } } }] } },
      ],
      legacyProjectQuarantinedAt: null,
      readAt: { not: null },
      userId: "user_1",
      withdrawnAt: null,
    });
  });
});
