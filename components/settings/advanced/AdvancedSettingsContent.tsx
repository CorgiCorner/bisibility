"use client";

import {
  AlteredResultsCard,
  type UpdateAlteredResults,
} from "@/components/settings/advanced/AlteredResultsCard";
import {
  type BackupExportAction,
  BackupExportCard,
} from "@/components/settings/advanced/BackupExportCard";
import { DataCacheSettings } from "@/components/settings/advanced/DataCacheSettings";
import {
  type DeleteProjectAction,
  DeleteProjectCard,
} from "@/components/settings/advanced/DeleteProjectCard";
import { RecentAuditCard } from "@/components/settings/advanced/RecentAuditCard";
import {
  type ProjectMigrationAction,
  SelfHostMigrationCard,
} from "@/components/settings/advanced/SelfHostMigrationCard";
import type { DataCachePage } from "@/lib/project-data-cache/schema";
import type { AuditEntry } from "@/lib/queries/audit";

type AdvancedProject = {
  domain: string;
  name: string;
  projectId: string;
  restoreAlteredSerpResults?: boolean;
  writeMode: "active" | "migration_hold" | "migrated";
};

export type AdvancedSettingsActions = {
  cancelMigration?: ProjectMigrationAction;
  deleteProject?: DeleteProjectAction;
  enableMigrationHold?: ProjectMigrationAction;
  exportBackup?: BackupExportAction;
  markProjectMigrated?: ProjectMigrationAction;
  reactivateProject?: ProjectMigrationAction;
  releaseMigrationHold?: ProjectMigrationAction;
};

export type AdvancedSettingsContentProps = {
  actions: AdvancedSettingsActions;
  auditEntries: readonly AuditEntry[] | null;
  canDeleteProject: boolean;
  canEditDataCache?: boolean;
  canManageMigration: boolean;
  canRestoreAlteredResults?: boolean;
  dataCache?: { ttlSeconds: number | null; page: DataCachePage } | null;
  updateAlteredResults?: UpdateAlteredResults;
  defaultMigrationTargetOrigin?: string;
  deployment: "cloud" | "self-host";
  project: AdvancedProject;
};

export function AdvancedSettingsContent({
  actions,
  auditEntries,
  canDeleteProject,
  canEditDataCache = false,
  canManageMigration,
  canRestoreAlteredResults = false,
  dataCache,
  updateAlteredResults,
  defaultMigrationTargetOrigin = "",
  deployment,
  project,
}: Readonly<AdvancedSettingsContentProps>) {
  return (
    <div className="flex flex-col gap-3.5 lg:max-w-[760px]" data-advanced-settings="">
      <AlteredResultsCard
        canEdit={canRestoreAlteredResults}
        projectId={project.projectId}
        restoreAlteredSerpResults={project.restoreAlteredSerpResults !== false}
        updateAlteredResults={updateAlteredResults}
      />
      {dataCache !== undefined ? (
        <DataCacheSettings
          canEdit={canEditDataCache}
          initial={dataCache}
          projectId={project.projectId}
        />
      ) : null}
      {auditEntries ? (
        <RecentAuditCard entries={auditEntries} projectId={project.projectId} />
      ) : null}
      {deployment === "cloud" ? (
        <BackupExportCard exportBackup={actions.exportBackup} projectId={project.projectId} />
      ) : (
        <SelfHostMigrationCard
          actions={actions}
          canManage={canManageMigration}
          defaultTargetOrigin={defaultMigrationTargetOrigin}
          domain={project.domain}
          projectId={project.projectId}
          projectName={project.name}
          writeMode={project.writeMode}
        />
      )}
      {canDeleteProject && actions.deleteProject ? (
        <DeleteProjectCard
          deleteProject={actions.deleteProject}
          domain={project.domain}
          projectId={project.projectId}
        />
      ) : null}
    </div>
  );
}
