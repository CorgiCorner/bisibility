export const DATA_MIGRATION_RECOVERY_COMMAND = "npm run db:migrate";

export type DataMigrationManifestEntry = {
  checksum: string;
  contractMigrationId: string;
  execution: "deploy-blocking";
  id: string;
  lifecycle: "active" | "retired";
  prerequisiteSchemaMigrationId: string;
};

export const dataMigrationManifest: readonly DataMigrationManifestEntry[] = [
  {
    checksum: "c2c02bd144e0e075e672ab180522c00837eba3c48fb8cd2b83ee64848b6a060e",
    contractMigrationId: "20261001010000_drop_keyword_schedules",
    execution: "deploy-blocking",
    id: "20260902033000_keyword_schedules_to_check_schedules",
    lifecycle: "active",
    prerequisiteSchemaMigrationId: "20260902030000_rank_check_runs",
  },
  {
    checksum: "db73e85f34f3f3b9e1aa27a20f7f4138a822bb42374306db63e5dca6ef3d133a",
    contractMigrationId: "20261001010000_drop_keyword_schedules",
    execution: "deploy-blocking",
    id: "20260904210000_run_start_semantics",
    lifecycle: "active",
    prerequisiteSchemaMigrationId: "20260902030000_rank_check_runs",
  },
  {
    checksum: "f3d9874cf0e546515b3d0a6a8947b1ad8670d270b5a7e83d50584a6b8b7d2b28",
    contractMigrationId: "20261011050000_drop_project_spending_cap",
    execution: "deploy-blocking",
    id: "20261011021000_accounting_history",
    lifecycle: "active",
    prerequisiteSchemaMigrationId: "20261011020000_accounting_history_snapshot",
  },
  {
    checksum: "8cbbdfcf95383a823102e7b8729674e72ce5b1013d4f694bcf61a6a9e9b3fb75",
    contractMigrationId: "20261014000000_legacy_web_policy_complete",
    execution: "deploy-blocking",
    id: "20261013000000_legacy_web_policy",
    lifecycle: "active",
    prerequisiteSchemaMigrationId: "20261012200600_measurement_definition_authority",
  },
  {
    checksum: "21e3c54a67de022f5d8acadf956de5211c1207770444f36eed5fe925f3171a90",
    contractMigrationId: "20261104063000_legacy_notification_quarantine_complete",
    execution: "deploy-blocking",
    id: "20261104061000_legacy_notification_quarantine",
    lifecycle: "active",
    prerequisiteSchemaMigrationId: "20261104060000_legacy_notification_quarantine",
  },
  {
    checksum: "89cdf0fec60ec0740865aad57629e46532dbb6ea2fabe73b4502f6d3f42207dc",
    contractMigrationId: "20261120010000_drop_schedule_default_and_sync_flags",
    execution: "deploy-blocking",
    id: "20261117213100_project_sync_pauses",
    lifecycle: "active",
    prerequisiteSchemaMigrationId: "20261117213000_project_sync_pauses",
  },
];

export function activeDataMigrationManifest() {
  return dataMigrationManifest.filter((migration) => migration.lifecycle === "active");
}
