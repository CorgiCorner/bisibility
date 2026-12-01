import { beforeEach, describe, expect, it, vi } from "vitest";
import { setRestoreAlteredSerpResults } from "./altered-results";

const projectId = "prj_abcdefghijklmnopqrstuvwx";
const mocks = vi.hoisted(() => ({
  getActionActor: vi.fn(),
  prisma: {
    project: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
  },
  recordAppAction: vi.fn(),
  requireProjectScope: vi.fn(),
  revalidateSettingsViews: vi.fn(),
  writeAudit: vi.fn(),
}));

vi.mock("@/lib/actions/_shared", () => ({
  getActionActor: mocks.getActionActor,
  parseActionInput: (schema: { parse: (input: unknown) => unknown }, input: unknown) =>
    schema.parse(input),
  requireProjectScope: mocks.requireProjectScope,
  revalidateSettingsViews: mocks.revalidateSettingsViews,
}));
vi.mock("@/lib/activity/app-mutation", () => ({ recordAppAction: mocks.recordAppAction }));
vi.mock("@/lib/auth/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));

describe("setRestoreAlteredSerpResults", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getActionActor.mockResolvedValue({ id: "user_1" });
    mocks.requireProjectScope.mockResolvedValue({ id: "project_1", publicId: projectId });
    mocks.prisma.project.findUniqueOrThrow.mockResolvedValue({ restoreAlteredSerpResults: true });
    mocks.prisma.project.update.mockResolvedValue({ restoreAlteredSerpResults: false });
  });

  it("saves the setting for a project owner and audits the change", async () => {
    await expect(
      setRestoreAlteredSerpResults({ projectId, restoreAlteredSerpResults: false }),
    ).resolves.toEqual({ restoreAlteredSerpResults: false });

    expect(mocks.requireProjectScope).toHaveBeenCalledWith({ id: "user_1" }, "update", projectId, {
      requiredRole: "owner",
      type: "project",
    });
    expect(mocks.prisma.project.update).toHaveBeenCalledWith({
      data: { restoreAlteredSerpResults: false },
      select: { restoreAlteredSerpResults: true },
      where: { id: "project_1" },
    });
    expect(mocks.writeAudit).toHaveBeenCalledWith({
      action: "settings.altered_results.update",
      actorId: "user_1",
      after: { restoreAlteredSerpResults: false },
      before: { restoreAlteredSerpResults: true },
      projectId: "project_1",
      targetId: projectId,
      targetType: "project",
    });
    expect(mocks.revalidateSettingsViews).toHaveBeenCalledOnce();
  });

  it("does not write when the caller is not a project owner", async () => {
    mocks.requireProjectScope.mockRejectedValue(new Error("Forbidden"));

    await expect(
      setRestoreAlteredSerpResults({ projectId, restoreAlteredSerpResults: false }),
    ).rejects.toThrow("Forbidden");
    expect(mocks.prisma.project.update).not.toHaveBeenCalled();
    expect(mocks.writeAudit).not.toHaveBeenCalled();
  });
});
