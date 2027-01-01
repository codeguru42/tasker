import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { words as wordsOf } from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const NAME = "ticket-planner-handoff";
const path = familyTemplatePath("start", NAME);
const placeholders = [
  "REPO_KEY",
  "INITIAL_NAME",
  "OWN_NAME",
  "MILESTONE_SLUG",
  "FINAL_PATH",
  "RUN_FOLDER",
  "OLDER_RUN_FOLDERS",
  "REPORT_PANE_ID",
  "SCRIPTS_DIR",
  "SESSION_HANDOFF_PATH",
  "SUBAGENT_OVERRIDES",
  "NAME_COMMAND",
];
const PLANNER_FOLDER = "/data/codeguru42-tasker/say-hi-it-s/ticket-planner";
const NAME_COMMAND = `tasker name-codex-session 'Ticket planner: Say "hi" \\ it'\\''s' --session-id '7'`;
const values = {
  REPO_KEY: "codeguru42/tasker",
  INITIAL_NAME: `Say "hi" \\ it's`,
  OWN_NAME: `Ticket planner: Say "hi" \\ it's`,
  MILESTONE_SLUG: "say-hi-it-s",
  FINAL_PATH: "/data/codeguru42-tasker/say-hi-it-s/spec-planners/final",
  RUN_FOLDER: `${PLANNER_FOLDER}/3`,
  OLDER_RUN_FOLDERS: `${PLANNER_FOLDER}/2\n${PLANNER_FOLDER}/1`,
  REPORT_PANE_ID: "w11:pG",
  SCRIPTS_DIR: "/opt/tasker/herdr-scripts",
  SESSION_HANDOFF_PATH: `${PLANNER_FOLDER}/3/handoffs/2.md`,
  SUBAGENT_OVERRIDES: '{"task":{"model":"opus"}}',
  NAME_COMMAND,
};
const expected = {
  repo_key: "codeguru42/tasker",
  initial_name: `Say "hi" \\ it's`,
  own_name: `Ticket planner: Say "hi" \\ it's`,
  milestone_slug: "say-hi-it-s",
  final_path: "/data/codeguru42-tasker/say-hi-it-s/spec-planners/final",
  run_folder: `${PLANNER_FOLDER}/3`,
  older_run_folders: `${PLANNER_FOLDER}/2\n${PLANNER_FOLDER}/1`,
  report_pane_id: "w11:pG",
  scripts_dir: "/opt/tasker/herdr-scripts",
  session_handoff_path: `${PLANNER_FOLDER}/3/handoffs/2.md`,
  subagent_overrides: '{"task":{"model":"opus"}}',
  name_command: NAME_COMMAND,
};

describe("prompt-templates/start/ticket-planner-handoff.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    const { description, placeholders: declared } = readPromptTemplate(path);
    expect(Object.keys(declared)).toEqual(placeholders);
    expect(description).toBe("Load this template when you start the new session of a ticket planner in a handoff.");
  });

  it("fills the exact JSON object before and after the prompt lines join", () => {
    const body = familyTemplateBody("start", NAME);
    expect([...body.matchAll(/```json\n[\s\S]*?\n```/g)]).toHaveLength(1);
    const filled = fillFamilyTemplate("start", NAME, values);
    const fields = readPromptFields(filled);
    expect(fields).toEqual(expected);
    expect(Object.keys(fields)).toEqual(Object.keys(expected));
    expect(readPromptFields(filled.split("\n").join(" "))).toEqual(expected);
  });

  it.each([
    ["MILESTONE_SLUG", "milestone_slug"],
    ["FINAL_PATH", "final_path"],
    ["OLDER_RUN_FOLDERS", "older_run_folders"],
    ["REPORT_PANE_ID", "report_pane_id"],
    ["NAME_COMMAND", "name_command"],
  ])("fills null for %s", (placeholder, field) => {
    const filled = fillFamilyTemplate("start", NAME, { ...values, [placeholder]: null });
    expect(readPromptFields(filled)).toEqual({ ...expected, [field]: null });
  });

  it.each([
    "Your role is `ticket-planner`.",
    "This start is a start after a handoff.",
    "AGENTS.md",
    "docs/planner.md",
    "The field `session_handoff_path` gives the path of your handoff file.",
  ])("contains: %s", (text) => {
    expect(wordsOf(familyTemplateBody("start", NAME)).join(" ")).toContain(text);
  });

  // The docs give the kinds of ticket planner, the steps and the rules.
  it.each([
    ["the milestone title", /milestone_title/i],
    ["a milestone planner", /milestone planner/i],
    ["a ticket set planner", /ticket set planner/i],
    ["a numbered step", /^\s*\d+\.\s/m],
    ["a link to a rule", /\]\(|\.md#/],
  ])("does not name %s", (_name, pattern) => {
    const body = familyTemplateBody("start", NAME);
    expect(body).not.toMatch(pattern);
    expect(wordsOf(body).join(" ")).not.toMatch(pattern);
  });
});
