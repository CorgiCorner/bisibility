import type { AdvancedSettingsContentProps } from "@/components/settings/advanced/AdvancedSettingsContent";
import { unstable_rethrow } from "@/tests/next-navigation";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.restoreAllMocks());

const mocks = vi.hoisted(() => ({
  advancedContent: vi.fn((props: AdvancedSettingsContentProps) => (
    <div
      data-cache-available={String(props.dataCache !== null)}
      data-deployment={props.deployment}
      data-project={props.project.projectId}
    >
      advanced
    </div>
  )),
  canProjectAction: vi.fn(),
  canReadProjectAudit: vi.fn(),
  configuredMigrationTargetOrigin: vi.fn(() => "https://cloud.example.com"),
  deploymentMode: vi.fn(),
  getAuditLogView: vi.fn(),
  getProjectRole: vi.fn(),
  readCache: vi.fn(),
  requireReadableProject: vi.fn(),
}));

vi.mock("@/components/settings/advanced/AdvancedSettingsContent", () => ({
  AdvancedSettingsContent: mocks.advancedContent,
}));
vi.mock("@/i18n/catalog-loader.server", () => ({ loadCoreMessages: vi.fn(async () => ({})) }));
vi.mock("@/i18n/document-locale.server", () => ({
  resolveRegionalDocumentLocale: vi.fn(async () => ({ locale: "en", timeZone: "UTC" })),
}));
vi.mock("@/components/settings/shell/SettingsShell", () => ({
  SettingsShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/lib/actions/altered-results", () => ({ setRestoreAlteredSerpResults: vi.fn() }));
vi.mock("@/lib/actions/cloud", () => ({ exportCloudImportPackage: vi.fn() }));
vi.mock("@/lib/actions/project-data-cache", () => ({ readProjectDataCache: mocks.readCache }));
vi.mock("@/lib/actions/project-write-mode", () => ({
  cancelMigration: vi.fn(),
  enableMigrationHold: vi.fn(),
  markProjectMigrated: vi.fn(),
  reactivateProject: vi.fn(),
  releaseMigrationHold: vi.fn(),
}));
vi.mock("@/app/(regional)/app/(workspace)/[project]/settings/actions", () => ({
  deleteWorkspace: vi.fn(),
}));
vi.mock("@/lib/auth/authorize", () => ({ getProjectRole: mocks.getProjectRole }));
vi.mock("@/lib/auth/capabilities", () => ({
  canProjectAction: mocks.canProjectAction,
  canReadProjectAudit: mocks.canReadProjectAudit,
}));
vi.mock("@/lib/deployment/deployment", () => ({ deploymentMode: mocks.deploymentMode }));
vi.mock("@/lib/migration/target-origin", () => ({
  configuredMigrationTargetOrigin: mocks.configuredMigrationTargetOrigin,
}));
vi.mock("@/lib/queries/_auth", () => ({
  requireReadableProject: mocks.requireReadableProject,
}));
vi.mock("@/lib/queries/audit", () => ({ getAuditLogView: mocks.getAuditLogView }));

import AdvancedSettingsPage from "@/app/(regional)/app/(workspace)/[project]/settings/(sections)/advanced/page";

describe("AdvancedSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireReadableProject.mockResolvedValue({
      actor: { id: "user_1", memberships: [] },
      project: {
        domain: "example.com",
        id: "project_1",
        name: "Example project",
        publicId: "prj_story",
        writeMode: "active",
      },
    });
    mocks.getProjectRole.mockReturnValue("owner");
    mocks.canProjectAction.mockReturnValue(true);
    mocks.canReadProjectAudit.mockReturnValue(true);
    mocks.getAuditLogView.mockResolvedValue({ authorized: true, entries: [] });
    mocks.readCache.mockResolvedValue({
      ttlSeconds: null,
      page: { available: true, entries: [], cursor: "0" },
    });
  });

  it("loads backup export for a hosted owner without the move-to-self-host contract", async () => {
    mocks.deploymentMode.mockReturnValue("cloud");
    render(await AdvancedSettingsPage({ params: Promise.resolve({ project: "prj_story" }) }));

    expect(screen.getByRole("main")).toContainElement(screen.getByText("advanced"));
    const props = mocks.advancedContent.mock.calls[0]?.[0];
    expect(props).toMatchObject({
      canDeleteProject: true,
      canManageMigration: true,
      deployment: "cloud",
    });
    expect(props.actions.exportBackup).toEqual(expect.any(Function));
    expect(props.actions.cancelMigration).toBeUndefined();
  });

  it("wires self-host transfer actions and never loads the hosted Move contract", async () => {
    mocks.deploymentMode.mockReturnValue("self-host");
    render(await AdvancedSettingsPage({ params: Promise.resolve({ project: "prj_story" }) }));

    const props = mocks.advancedContent.mock.calls[0]?.[0];
    expect(props.deployment).toBe("self-host");
    expect(props.actions.exportBackup).toBeUndefined();
    expect(props.actions.enableMigrationHold).toEqual(expect.any(Function));
    expect(props.defaultMigrationTargetOrigin).toBe("https://cloud.example.com");
  });

  it("does not pass destructive or migration mutations to a viewer", async () => {
    mocks.deploymentMode.mockReturnValue("cloud");
    mocks.getProjectRole.mockReturnValue("viewer");
    mocks.canProjectAction.mockReturnValue(false);
    mocks.canReadProjectAudit.mockReturnValue(false);
    render(await AdvancedSettingsPage({ params: Promise.resolve({ project: "prj_story" }) }));

    expect(mocks.getAuditLogView).not.toHaveBeenCalled();
    const props = mocks.advancedContent.mock.calls[0]?.[0];
    expect(props.actions.deleteProject).toBeUndefined();
    expect(props.actions.exportBackup).toEqual(expect.any(Function));
  });

  it.each(["migration_hold", "migrated"])(
    "hides project deletion while the project is %s",
    async (writeMode) => {
      mocks.deploymentMode.mockReturnValue("cloud");
      mocks.requireReadableProject.mockResolvedValue({
        actor: { id: "user_1", memberships: [] },
        project: {
          domain: "example.com",
          id: "project_1",
          name: "Example project",
          publicId: "prj_story",
          writeMode,
        },
      });

      render(await AdvancedSettingsPage({ params: Promise.resolve({ project: "prj_story" }) }));

      const props = mocks.advancedContent.mock.calls[0]?.[0];
      expect(props.canDeleteProject).toBe(false);
      expect(props.actions.deleteProject).toBeUndefined();
    },
  );

  it("keeps Advanced settings usable when the cache query fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.deploymentMode.mockReturnValue("cloud");
    mocks.readCache.mockRejectedValueOnce(new Error("cache database unavailable"));
    render(await AdvancedSettingsPage({ params: Promise.resolve({ project: "prj_story" }) }));
    const props = mocks.advancedContent.mock.calls[0]?.[0];
    expect(props.dataCache).toBeNull();
    expect(log).toHaveBeenCalledWith("[settings] Project cache unavailable.");
  });

  it("propagates Next navigation control flow from a cache read", async () => {
    const redirect = new Error("redirect");
    mocks.readCache.mockRejectedValueOnce(redirect);
    unstable_rethrow.mockImplementationOnce((error) => {
      throw error;
    });
    await expect(
      AdvancedSettingsPage({ params: Promise.resolve({ project: "prj_story" }) }),
    ).rejects.toBe(redirect);
  });
});
