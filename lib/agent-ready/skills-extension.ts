import type { TaskSkill } from "@/lib/agent-ready/skills/types";

/** Standalone core serves only its own task skills. */
export function deploymentTaskSkills(): readonly TaskSkill[] {
  return [];
}
