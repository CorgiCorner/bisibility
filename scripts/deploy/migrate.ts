#!/usr/bin/env -S node --experimental-transform-types

import { access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { withPreDataMigrations } from "./pre-data-migrations";
import { runDataMigrations } from "../data-migrations/run";
import { completedDataMigrations } from "./completed-data-migrations";
import { activeDataMigrationManifest } from "../../lib/data-migrations/manifest";
import { runStagedMigrationPipeline } from "./staged-data-migrations";
import { assertMigrationPostgresVersion } from "./postgres-version";
import {
  deferredValidationEnvironment,
  nonPublicMigrationSchema,
  repairPublicPinnedRoutines,
} from "../../lib/db/migration-routine-scopes";

type PrismaRuntime = {
  cli: string;
  config: string;
};

async function exists(path: string) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function resolvePrismaRuntime(
  projectRoot: string,
  pathExists: (path: string) => Promise<boolean> = exists,
): Promise<PrismaRuntime> {
  const packaged = {
    cli: join(projectRoot, "migrate-cli", "node_modules", "prisma", "build", "index.js"),
    config: join(projectRoot, "migrate-cli", "prisma.config.ts"),
  };
  if ((await pathExists(packaged.cli)) && (await pathExists(packaged.config))) {
    return packaged;
  }
  const local = {
    cli: join(projectRoot, "node_modules", "prisma", "build", "index.js"),
    config: join(projectRoot, "prisma.config.ts"),
  };
  if ((await pathExists(local.cli)) && (await pathExists(local.config))) {
    return local;
  }
  throw new Error("Prisma migrate deploy runtime is incomplete.");
}

export async function runPrismaMigrateDeploy(
  runtime: PrismaRuntime,
  projectRoot: string,
  migrationsPath?: string,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const child = spawn(
    process.execPath,
    [runtime.cli, "--config", runtime.config, "migrate", "deploy"],
    {
      cwd: projectRoot,
      env: {
        ...environment,
        ...(migrationsPath ? { BISIBILITY_MIGRATIONS_PATH: migrationsPath } : {}),
      },
      stdio: "inherit",
    },
  );
  const code = await new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (exitCode) => resolve(exitCode ?? 1));
  });
  if (code !== 0) {
    throw new Error(`Prisma migrate deploy failed with exit code ${code}.`);
  }
}

/**
 * On a schema other than `public`, one historical migration creates trigger routines pinned to
 * `public`. Migrate with body validation deferred, then re-scope those routines before any data
 * migration runs. Previews pass their own runner with stricter checks.
 */
export async function runSchemaScopedPrismaMigrateDeploy(
  runtime: PrismaRuntime,
  projectRoot: string,
  migrationsPath?: string,
  environment: NodeJS.ProcessEnv = process.env,
  { prisma = runPrismaMigrateDeploy, repair = repairPublicPinnedRoutines } = {},
) {
  if (!nonPublicMigrationSchema(environment)) {
    await prisma(runtime, projectRoot, migrationsPath, environment);
    return;
  }
  await prisma(runtime, projectRoot, migrationsPath, deferredValidationEnvironment(environment));
  await repair(environment);
}

type MigrationPipeline = {
  prisma: () => Promise<void>;
  runData: () => Promise<void>;
  contracts?: () => Promise<void>;
};

export async function runMigrationPipeline(pipeline: MigrationPipeline) {
  await pipeline.prisma();
  await pipeline.runData();
  await pipeline.contracts?.();
}

export async function runMigrations({
  prisma = runSchemaScopedPrismaMigrateDeploy,
  preflight = assertMigrationPostgresVersion,
} = {}) {
  await preflight();
  const projectRoot = dirname(fileURLToPath(new URL("../../package.json", import.meta.url)));
  const runtime = await resolvePrismaRuntime(projectRoot);
  await runStagedMigrationPipeline({
    activeIds: activeDataMigrationManifest().map((migration) => migration.id),
    completed: completedDataMigrations,
    prisma: (completed) =>
      withPreDataMigrations(projectRoot, (path) => prisma(runtime, projectRoot, path), completed),
    runData: () => runDataMigrations({ deferUnready: true }),
    contracts: () => prisma(runtime, projectRoot),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMigrations().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
