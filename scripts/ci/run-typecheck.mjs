#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildEnvironment, runTypecheckProjects } from "./run-build.mjs";

export function runTypecheck({ spawn = spawnSync, env = process.env, ...options } = {}) {
  return runTypecheckProjects({ spawn, env: buildEnvironment(env), ...options });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = runTypecheck();
}
