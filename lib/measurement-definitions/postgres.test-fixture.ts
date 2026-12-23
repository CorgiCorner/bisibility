import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  type BusinessPgFixture,
  businessLocationDatabase,
  seedBusinessProject,
  seedRetainedObservation,
} from "@/lib/business-location-store/postgres.test-fixture";
import { makePublicId } from "@/lib/db/public-id-resources";
import { DefinitionUnavailableError } from "./errors";
import { definitionSourceFixture } from "./fixtures";
import type { CaptureDefinitionInput, DefinitionProducerPorts } from "./model";

/**
 * The current client and compiler run against a historical schema only with the additive changes
 * made since: every user column the client writes, and the SQL side of the request compiler.
 */
async function adaptHistoricalSchema(client: BusinessPgFixture["client"]) {
  await client.query(
    'ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "siteAuditEmailUnsubscribedAt" TIMESTAMP(3)',
  );
  await client.query(
    await readFile(
      "prisma/migrations/20261213200000_measurement_request_compiler_v3/migration.sql",
      "utf8",
    ),
  );
}

/** Existing full-schema owned fixture. Proposed SQL must first be materialized into the host migration chain. */
export async function definitionDatabaseFixture(beforeMigration?: string) {
  const fixture = await businessLocationDatabase(undefined, beforeMigration);
  try {
    if (beforeMigration) await adaptHistoricalSchema(fixture.client);
    const intact = await fixture.client.query(
      "SELECT measurement_definition_authority_intact() AS intact",
    );
    if (!intact.rows[0]?.intact)
      throw new Error(
        "Reviewed definition-authority SQL must be materialized before executing this source suite.",
      );
    const project = await seedBusinessProject(fixture);
    const retained = await seedRetainedObservation(fixture, project.project.id);
    const rankCheckId = retained.run.rankCheckId;
    if (!rankCheckId) throw new Error("Definition fixture requires its persisted rank check.");
    const observation = { ...retained, run: { ...retained.run, rankCheckId } };
    const config = definitionSourceFixture().policy.config!;
    // A real provider: the SQL authority and the compiler agree on stop-on-match only for these.
    config.adapters[0].providerId = "serpapi";
    const host: DefinitionProducerPorts = {
      assertOwnExecution: async (tx, owner, input) => {
        const check = await tx.rankCheck.findFirst({
          where: {
            id: owner.rankCheckId,
            keywordId: input.keywordId,
            keyword: { projectId: input.projectId },
          },
          select: { id: true },
        });
        if (!check) throw new DefinitionUnavailableError();
        return { kind: "user" as const, actorId: project.writer.id };
      },
      assertImplementedAdapter: async (_tx, source, providerId) => {
        if (!source.policy.config?.adapters.some((entry) => entry.providerId === providerId))
          throw new DefinitionUnavailableError();
      },
      // Synthetic in-transaction persistence verifies rollback, not the production audit declaration registry.
      recordMutation: async (tx, event) => {
        await tx.auditLog.create({
          data: {
            publicId: makePublicId("audit"),
            action: "measurement_definition.fixture",
            actorId: event.actorId,
            projectId: event.projectId,
            targetId: project.project.publicId,
            targetType: "project",
            after: { operation: event.operation, revisionId: event.revisionId },
          },
        });
      },
    };
    const input: CaptureDefinitionInput = {
      projectId: project.project.id,
      keywordId: observation.keyword.id,
      providerId: "serpapi",
      owner: {
        rankCheckId: observation.run.rankCheckId,
        executionKey: randomUUID(),
        queuedTaskId: null,
      },
    };
    return { ...fixture, project, observation, input, host, config };
  } catch (error) {
    await fixture.close();
    throw error;
  }
}
