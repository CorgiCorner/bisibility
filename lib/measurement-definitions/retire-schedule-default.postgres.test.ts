import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { makePublicId } from "@/lib/db/public-id";
import { writeProjectSyncPause } from "@/lib/schedules/sync-pauses";
import { expect, it, vi } from "vitest";
import { definitionFingerprint } from "./canonical";
import { definitionDatabaseFixture } from "./postgres.test-fixture";
import { definitionSourceSchema } from "./schema";

vi.mock("server-only", () => ({}));

it("keeps both legacy and current inserts compatible with the reviewed definition projection", async () => {
  const f = await definitionDatabaseFixture("20261120010000_drop_schedule_default_and_sync_flags");
  try {
    const oldProjectId = randomUUID();
    const oldScheduleId = randomUUID();
    const oldKeywordId = randomUUID();
    const locationId = f.observation.keyword.locationId;
    await f.client.query(
      `INSERT INTO projects (id, "publicId", name, domain, "ownerId", "updatedAt",
          "domainRatingEnabled", "sitemapMonitoringEnabled")
        VALUES ($1,$2,'Previous project','example.com',$3,now(),false,false)`,
      [oldProjectId, makePublicId("prj"), f.project.owner.id],
    );
    await f.client.query(
      `INSERT INTO check_schedules (id, "publicId", "projectId", name, frequency, "updatedAt", "isDefault")
        VALUES ($1,$2,$3,'Previous schedule','daily',now(),true)`,
      [oldScheduleId, makePublicId("sch"), oldProjectId],
    );
    await f.client.query(
      `INSERT INTO keywords (id, "publicId", "projectId", text, location, "locationId", "checkScheduleId", "updatedAt")
        VALUES ($1,$2,$3,'previous keyword','Synthetic',$4,$5,now())`,
      [oldKeywordId, makePublicId("kw"), oldProjectId, locationId, oldScheduleId],
    );

    const currentProjectId = f.project.project.id;
    const currentKeywordId = f.observation.keyword.id;
    const currentSchedule = await f.db.checkSchedule.create({
      data: {
        projectId: currentProjectId,
        publicId: makePublicId("sch"),
        frequency: "daily",
        name: "Current schedule",
      },
    });
    await f.db.keyword.update({
      where: { id: currentKeywordId },
      data: { checkScheduleId: currentSchedule.id },
    });

    const columns = await f.client.query(
      `SELECT p.id, p."domainRatingEnabled", p."sitemapMonitoringEnabled", c."isDefault"
        FROM projects p JOIN check_schedules c ON c."projectId" = p.id
        WHERE p.id = ANY($1::text[])`,
      [[oldProjectId, currentProjectId]],
    );
    expect(columns.rows).toHaveLength(2);
    expect(columns.rows).toEqual(
      expect.arrayContaining([
        {
          id: oldProjectId,
          domainRatingEnabled: false,
          sitemapMonitoringEnabled: false,
          isDefault: true,
        },
        {
          id: currentProjectId,
          domainRatingEnabled: true,
          sitemapMonitoringEnabled: true,
          isDefault: false,
        },
      ]),
    );

    const reviewed = await readFile(
      "prisma/migrations/20261012200600_measurement_definition_authority/migration.sql",
      "utf8",
    );
    const original = reviewed.match(
      /CREATE FUNCTION measurement_definition_source\([\s\S]+?\n\$\$;/,
    )?.[0];
    if (!original) throw new Error("Reviewed source projection is missing");
    await f.client.query(
      original.replace(
        "CREATE FUNCTION measurement_definition_source(",
        "CREATE FUNCTION measurement_definition_source_before_retirement(",
      ),
    );
    for (const [projectId, keywordId, isDefault] of [
      [oldProjectId, oldKeywordId, true],
      [currentProjectId, currentKeywordId, false],
    ] as const) {
      const {
        rows: [result],
      } = await f.client.query(
        `SELECT measurement_definition_source_before_retirement($1,$2) AS before,
                measurement_definition_source($1,$2) AS after`,
        [projectId, keywordId],
      );
      expect(result.before.policy.checkSchedule.isDefault).toBe(isDefault);
      expect(result.after.policy.restoreAlteredSerpResults).toBe(true);
      const retired = structuredClone(result.after);
      delete retired.policy.restoreAlteredSerpResults;
      expect(retired).toEqual(result.before);
      expect(definitionFingerprint(definitionSourceSchema.parse(retired))).toBe(
        definitionFingerprint(definitionSourceSchema.parse(result.before)),
      );
      expect(definitionFingerprint(definitionSourceSchema.parse(result.after))).not.toBe(
        definitionFingerprint(definitionSourceSchema.parse(result.before)),
      );
    }
    for (const kind of ["domain_rating", "sitemap_fetch"] as const) {
      for (const enabled of [false, true]) {
        await f.db.$transaction((tx) =>
          writeProjectSyncPause(tx, {
            actorId: null,
            enabled,
            kind,
            projectId: currentProjectId,
          }),
        );
        // Exact pause predicate used by the previous build's domain and sitemap sweeps.
        const eligible = await f.db.project.count({
          where: { id: currentProjectId, syncPauses: { none: { kind } } },
        });
        expect(eligible).toBe(enabled ? 1 : 0);
        expect(
          (
            await f.client.query(
              'SELECT "domainRatingEnabled", "sitemapMonitoringEnabled" FROM projects WHERE id = $1',
              [currentProjectId],
            )
          ).rows,
        ).toEqual([{ domainRatingEnabled: true, sitemapMonitoringEnabled: true }]);
      }
    }
    expect(
      (await f.client.query("SELECT measurement_definition_authority_intact() AS intact")).rows,
    ).toEqual([{ intact: true }]);
  } finally {
    await f.close();
  }
});
