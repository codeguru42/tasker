import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const path = familyTemplatePath("start", "ticket-planner");
const placeholders = ["REPO_KEY", "INITIAL_NAME", "PLANNER_SLUG", "FINAL_PATH", "SPEC_PLANNER_PANE_ID"];
const values = {
  REPO_KEY: "codeguru42/tasker",
  INITIAL_NAME: 'Say "hi" \\ it\'s',
  PLANNER_SLUG: "Say-hi-its",
  FINAL_PATH: "/data/codeguru42-tasker/Say-hi-its/spec-planners/final",
  SPEC_PLANNER_PANE_ID: "w11:pG",
};
const expected = {
  repo_key: "codeguru42/tasker",
  initial_name: 'Say "hi" \\ it\'s',
  planner_slug: "Say-hi-its",
  final_path: "/data/codeguru42-tasker/Say-hi-its/spec-planners/final",
  spec_planner_pane_id: "w11:pG",
};

describe("prompt-templates/start/ticket-planner.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  it("fills the exact JSON object before and after the prompt lines join", () => {
    const body = familyTemplateBody("start", "ticket-planner");
    expect([...body.matchAll(/```json\n[\s\S]*?\n```/g)]).toHaveLength(1);
    const filled = fillFamilyTemplate("start", "ticket-planner", values);
    expect(readPromptFields(filled)).toEqual(expected);
    expect(readPromptFields(filled.split("\n").join(" "))).toEqual(expected);
    for (const key of placeholders) {
      expect(body).toContain(`{{${key}}}`);
      expect(body.replace(/```json\n[\s\S]*?\n```/, "")).not.toContain(`{{${key}}}`);
    }
  });

  it("documents the M32 start, reads, acknowledgment, and gap command", () => {
    const body = familyTemplateBody("start", "ticket-planner");
    expect(body).toContain("M32 ticket planner");
    expect(body).toContain("AGENTS.md");
    expect(body).toContain("docs/planner.md");
    expect(body).toContain("docs/dev/planner-subagent/planner-subagent.md");
    expect(body).toContain("spec_planner_pane_id");
    expect(body).toContain("spec.md");
    expect(body).toContain("handoff.md");
    expect(body).toContain("ticket session's `$HERDR_PANE_ID`");
    expect(body).toContain("tasker spec-planner start <initial_name> --repo <repo_key> --new-tab --report-to \"$HERDR_PANE_ID\"");
    expect(body).toContain("The user supplies the milestone title in the tab.");
    expect(body).not.toMatch(/milestone_(?:title|name)/i);
    expect(body).not.toMatch(/create (?:or select|a) milestone/i);
  });

  it("documents the shell quote form and preserves the initial name as one argument", () => {
    const body = familyTemplateBody("start", "ticket-planner");
    expect(body).toContain("'\\''");
    const encoded = "'Say \"hi\" \\ it'\\''s'";
    const result = spawnSync("bash", ["-c", `set -- ${encoded}; printf '%s\\n' "$1"`], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout.trimEnd()).toBe(values.INITIAL_NAME);
  });
});
