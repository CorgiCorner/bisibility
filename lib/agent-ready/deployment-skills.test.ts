import { describe, expect, it, vi } from "vitest";
import { buildSkillArchive, getSkillArchive, taskSkillSkillMd } from "./archive";
import {
  createAgentSkillsIndex,
  createDeploymentSkillSourceFile,
  createSkillArchiveBytes,
} from "./documents";
import { taskSkills } from "./skills";
import type { TaskSkill } from "./skills/types";

const extra: TaskSkill = {
  slug: "deployment-fixture",
  title: "Deployment fixture",
  description: "Fixture skill supplied by a deployment.",
  compatibility: "Fixture only.",
  kind: "task-skill",
  version: "0.0.1",
  body: "# Deployment fixture\n",
};
const core = taskSkills[0];
const shadow: TaskSkill = { ...core, body: "# Replaced core body\n" };

vi.mock("./skills-extension", () => ({ deploymentTaskSkills: () => [shadow, extra] }));

describe("deployment task skills", () => {
  it("serves a deployment skill beside the core skills", () => {
    const entry = createAgentSkillsIndex("https://app.example.com").skills.find(
      (skill) => skill.name === extra.slug,
    );
    expect(entry).toMatchObject({
      type: "archive",
      url: `https://app.example.com/.well-known/agent-skills/${extra.slug}.tar.gz`,
    });
    expect(createSkillArchiveBytes(`${extra.slug}.tar.gz`)).toEqual(getSkillArchive(extra).bytes);
  });

  it("never lets a deployment skill replace a core slug", () => {
    const entries = createAgentSkillsIndex("https://app.example.com").skills.filter(
      (skill) => skill.name === core.slug && skill.type === "archive",
    );
    expect(entries).toHaveLength(1);
    expect(createSkillArchiveBytes(`${core.slug}.tar.gz`)).toEqual(buildSkillArchive(core));
    expect(createDeploymentSkillSourceFile(core.slug, "SKILL.md")).toBeNull();
  });

  it("serves a deployment skill as readable source, and only its own files", () => {
    expect(createDeploymentSkillSourceFile(extra.slug, "SKILL.md")).toBe(taskSkillSkillMd(extra));
    expect(createDeploymentSkillSourceFile(extra.slug, "missing.md")).toBeNull();
    expect(createDeploymentSkillSourceFile("unknown", "SKILL.md")).toBeNull();
  });
});
