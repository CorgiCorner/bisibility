import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dataMigrationManifest } from "@/lib/data-migrations/manifest";
import { makePublicId } from "@/lib/db/public-id";
import { activeDataMigrationImplementations } from "@/scripts/data-migrations/registry";
import { resolveActiveDataMigrations } from "@/scripts/data-migrations/resolver";
import { runActiveDataMigrations } from "@/scripts/data-migrations/runner";
import { expect, it, vi } from "vitest";
import { definitionFingerprint } from "./canonical";
import { definitionDatabaseFixture } from "./postgres.test-fixture";
import { assertDefinitionAtDispatch, captureDefinitionBeforeIo } from "./producer";
import { definitionSourceSchema } from "./schema";
import { readDefinitionHead } from "./storage";

vi.mock("server-only", () => ({}));

const migration = "20261120010000_drop_schedule_default_and_sync_flags";

async function verifyProjectionWrites(
  f: Awaited<ReturnType<typeof definitionDatabaseFixture>>,
  legacyId: string,
  currentId: string,
) {
  const { client, input } = f;
  const role = `projection_runtime_${randomUUID().replaceAll("-", "")}`;
  const readSource = () =>
    client.query("SELECT measurement_definition_source($1, $2) AS source", [
      input.projectId,
      input.keywordId,
    ]);
  const readAuthority = () =>
    client.query("SELECT measurement_definition_authority_intact() AS intact");

  await client.query("BEGIN");
  try {
    await client.query(`CREATE ROLE ${role} NOLOGIN`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await client.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,
    );
    await client.query(`SET LOCAL ROLE ${role}`);
    const before = await readSource();
    const writes = [
      ['DELETE FROM measurement_legacy_schedule_defaults WHERE "scheduleId" = $1', [legacyId]],
      ['INSERT INTO measurement_legacy_schedule_defaults ("scheduleId") VALUES ($1)', [currentId]],
      [
        'UPDATE measurement_legacy_schedule_defaults SET "scheduleId" = $1 WHERE "scheduleId" = $2',
        [currentId, legacyId],
      ],
    ] as const;
    for (const [sql, args] of writes) {
      await client.query("SAVEPOINT direct_write");
      await expect(client.query(sql, [...args])).rejects.toThrow(
        "definition_legacy_schedule_default_owned",
      );
      await client.query("ROLLBACK TO SAVEPOINT direct_write");
    }
    expect((await readSource()).rows).toEqual(before.rows);
    expect((await readAuthority()).rows).toEqual([{ intact: true }]);

    await client.query("RESET ROLE");
    await client.query("SAVEPOINT direct_truncate");
    await expect(client.query("TRUNCATE measurement_legacy_schedule_defaults")).rejects.toThrow(
      "definition_legacy_schedule_default_owned",
    );
    await client.query("ROLLBACK TO SAVEPOINT direct_truncate");
    for (const trigger of [
      "measurement_legacy_schedule_defaults_write",
      "measurement_legacy_schedule_defaults_truncate",
    ]) {
      await client.query(
        `ALTER TABLE measurement_legacy_schedule_defaults DISABLE TRIGGER ${trigger}`,
      );
      expect((await readAuthority()).rows).toEqual([{ intact: false }]);
      await client.query(
        `ALTER TABLE measurement_legacy_schedule_defaults ENABLE TRIGGER ${trigger}`,
      );
      expect((await readAuthority()).rows).toEqual([{ intact: true }]);
    }
    await client.query("SAVEPOINT projection_fk");
    await client.query(`ALTER TABLE measurement_legacy_schedule_defaults
      DROP CONSTRAINT "measurement_legacy_schedule_defaults_scheduleId_fkey"`);
    expect((await readAuthority()).rows).toEqual([{ intact: false }]);
    await client.query("ROLLBACK TO SAVEPOINT projection_fk");

    await client.query(`SET LOCAL ROLE ${role}`);
    await client.query("DELETE FROM check_schedules WHERE id = $1", [legacyId]);
    expect((await client.query("SELECT * FROM measurement_legacy_schedule_defaults")).rows).toEqual(
      [],
    );
    expect((await readAuthority()).rows).toEqual([{ intact: true }]);
  } finally {
    await client.query("ROLLBACK");
  }
}

it("keeps definition bytes, epochs and the existing binding through the physical drop", async () => {
  const f = await definitionDatabaseFixture(migration);
  try {
    const projectId = f.project.project.id;
    await f.client.query(
      `UPDATE projects SET domain = 'example.com', "domainRatingEnabled" = false,
        "measurementPolicyConfig" = $2 WHERE id = $1`,
      [projectId, JSON.stringify(f.config)],
    );
    const legacy = await f.db.checkSchedule.create({
      data: { projectId, publicId: makePublicId("sch"), name: "Legacy", frequency: "daily" },
    });
    const current = await f.db.checkSchedule.create({
      data: { projectId, publicId: makePublicId("sch"), name: "Current", frequency: "daily" },
    });
    await f.client.query('UPDATE check_schedules SET "isDefault" = true WHERE id = $1', [
      legacy.id,
    ]);
    await f.db.keyword.update({
      where: { id: f.input.keywordId },
      data: { checkScheduleId: legacy.id },
    });
    const other = await f.db.keyword.create({
      data: {
        projectId,
        publicId: makePublicId("kw"),
        text: "current cadence",
        location: f.observation.keyword.location,
        locationId: f.observation.keyword.locationId,
        checkScheduleId: current.id,
      },
    });

    const deploymentData = await resolveActiveDataMigrations(
      dataMigrationManifest,
      activeDataMigrationImplementations,
    );
    const apply = await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8");
    await expect(f.client.query(apply)).rejects.toThrow(
      "finish the keyword schedule import before dropping the default flag",
    );
    await f.client.query("ROLLBACK");
    const db = {
      query: (sql: string, values?: readonly unknown[]) =>
        f.client.query(sql, values ? [...values] : undefined),
    };
    const runData = (id: string) =>
      runActiveDataMigrations(
        db,
        deploymentData.filter((entry) => entry.id === id),
        {
          batchSize: 10,
          log: () => undefined,
        },
      );
    await runData("20260902033000_keyword_schedules_to_check_schedules");
    await expect(f.client.query(apply)).rejects.toThrow(
      "finish the sync pause backfill before dropping the flags",
    );
    await f.client.query("ROLLBACK");
    const syncBackfill = deploymentData.find(
      ({ id }) => id === "20261117213100_project_sync_pauses",
    );
    if (!syncBackfill) throw new Error("Sync pause backfill is missing from the manifest");
    await runData(syncBackfill.id);
    const setSyncChecksum = (checksum: string) =>
      f.client.query("UPDATE data_migrations SET checksum = $1 WHERE id = $2", [
        checksum,
        syncBackfill.id,
      ]);
    await setSyncChecksum("0".repeat(64));
    await expect(f.client.query(apply)).rejects.toThrow(
      "finish the sync pause backfill before dropping the flags",
    );
    await f.client.query("ROLLBACK");
    await setSyncChecksum(syncBackfill.checksum);

    const snapshots = async () => {
      const { rows } = await f.client.query<{ source: unknown }>(
        `SELECT measurement_definition_source($1, keyword) AS source
         FROM unnest($2::text[]) WITH ORDINALITY AS input(keyword, n) ORDER BY n`,
        [projectId, [f.input.keywordId, other.id]],
      );
      return rows.map(({ source }) => ({
        source,
        fingerprint: definitionFingerprint(definitionSourceSchema.parse(source)),
      }));
    };
    const capture = () => f.db.$transaction((tx) => captureDefinitionBeforeIo(tx, f.input, f.host));
    const bound = await capture();
    const before = await snapshots();
    const readHead = () =>
      f.db.$transaction((tx) => readDefinitionHead(tx, projectId, f.input.keywordId));
    const head = await readHead();
    expect(head?.sourceFingerprint).toBe(before[0].fingerprint);
    expect(
      before.map(
        ({ source }) => definitionSourceSchema.parse(source).policy.checkSchedule?.isDefault,
      ),
    ).toEqual([true, false]);

    await f.client.query(apply);

    const after = await snapshots();
    expect(after.map(({ fingerprint }) => fingerprint)).toEqual(
      before.map(({ fingerprint }) => fingerprint),
    );
    expect(after).toEqual(before);
    expect(await readHead()).toEqual(head);
    expect(await capture()).toEqual(bound);
    await f.db.$transaction((tx) => assertDefinitionAtDispatch(tx, bound, f.host));
    expect(
      (await f.client.query("SELECT measurement_definition_authority_intact() AS intact")).rows,
    ).toEqual([{ intact: true }]);
    expect(
      (
        await f.client.query(
          `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND (
         (table_name = 'projects' AND column_name IN ('domainRatingEnabled', 'sitemapMonitoringEnabled'))
         OR (table_name = 'check_schedules' AND column_name = 'isDefault')
       )`,
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await f.client.query(
          `SELECT to_regclass('check_schedules_one_default_per_project') AS name`,
        )
      ).rows,
    ).toEqual([{ name: null }]);
    expect(
      await f.db.projectSyncPause.findMany({ where: { projectId }, select: { kind: true } }),
    ).toEqual([{ kind: "domain_rating" }]);

    await f.db.checkSchedule.update({ where: { id: legacy.id }, data: { serpDepth: 20 } });
    const changed = definitionSourceSchema.parse((await snapshots())[0].source);
    expect(changed.policy.checkSchedule?.isDefault).toBe(true);
    expect(BigInt(changed.epochs.checkSchedule ?? "-1")).toBe(
      BigInt(bound.source.epochs.checkSchedule ?? "-1") + 1n,
    );
    await verifyProjectionWrites(f, legacy.id, current.id);
  } finally {
    await f.close();
  }
});
