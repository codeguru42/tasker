import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { words } from "../../helpers/doc-text.js";
import { handoffPromptRead, orchestratorDocWordRuns, promptWordCount } from "../../helpers/orchestrator-prompts.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const path = familyTemplatePath("handoff", "orchestrator");
const body = (): string => familyTemplateBody("handoff", "orchestrator");
const fill = (values: Record<string, string | null>): string => fillFamilyTemplate("handoff", "orchestrator", values);

const FOLDER = "/data/codeguru42-tasker/m31-orchestrator/orchestrator";
const INITIAL_NAME = `M31 — "Orchestrator" \\ it's`;
const NAME_COMMAND = "tasker name-codex-session 'orchestrator-m31' --session-id '7'";
const VALUES = {
  REPO_KEY: "codeguru42/tasker",
  INITIAL_NAME,
  OWN_NAME: "orchestrator-m31",
  ORCHESTRATOR_FOLDER: FOLDER,
  REPORT_PANE_ID: "w11:pG",
  SCRIPTS_DIR: "/opt/tasker/herdr-scripts",
  SESSION_HANDOFF_PATH: `${FOLDER}/handoffs/2.md`,
  SUBAGENT_OVERRIDES: '{"task":{"model":"opus"}}',
  NAME_COMMAND,
};
const FIELDS = {
  repo_key: "codeguru42/tasker",
  initial_name: INITIAL_NAME,
  own_name: "orchestrator-m31",
  orchestrator_folder: FOLDER,
  report_pane_id: "w11:pG",
  scripts_dir: "/opt/tasker/herdr-scripts",
  session_handoff_path: `${FOLDER}/handoffs/2.md`,
  subagent_overrides: '{"task":{"model":"opus"}}',
  name_command: NAME_COMMAND,
};
const ROLE_TEXT =
  "You are an orchestrator. Your role is `orchestrator`. This start is a start after a handoff.";
const START_TEXT =
  "Then follow the start steps of docs/orchestrator.md. The field `session_handoff_path` gives the path of your handoff file. The JSON fields give the start data:";

describe("prompt-templates/handoff/orchestrator.md", () => {
  it("is a valid prompt template", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
  });

  it("has a description for a load at the start of the new session", () => {
    expect(readPromptTemplate(path).description).toBe(
      "Load this template when you start the new session of an orchestrator in a handoff.",
    );
  });

  it("has the placeholders in order", () => {
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(Object.keys(VALUES));
  });

  it("has at most 150 words besides the prompt read", () => {
    expect(promptWordCount(body())).toBeLessThanOrEqual(150);
  });

  it("shares no 8-word run with the docs", () => {
    expect(orchestratorDocWordRuns(body())).toEqual([]);
  });

  it("names no operator", () => {
    expect(body().toLowerCase()).not.toContain("operator");
  });

  it("holds the prompt read alone on a line", () => {
    expect(body().split("\n")).toContain(handoffPromptRead("docs/orchestrator.md"));
  });

  it("gives the role, the prompt read, the start steps and the JSON block in this order", () => {
    const text = words(body()).join(" ");
    const parts = [ROLE_TEXT, handoffPromptRead("docs/orchestrator.md"), START_TEXT, "```json"];
    expect(text.startsWith(parts.join(" "))).toBe(true);
  });

  it("fills the exact JSON object before and after the prompt lines join", () => {
    expect([...body().matchAll(/```json\n[\s\S]*?\n```/g)]).toHaveLength(1);
    const filled = fill(VALUES);
    const fields = readPromptFields(filled);
    expect(fields).toEqual(FIELDS);
    expect(Object.keys(fields)).toEqual(Object.keys(FIELDS));
    expect(readPromptFields(filled.split("\n").join(" "))).toEqual(FIELDS);
  });

  it.each([
    ["REPORT_PANE_ID", "report_pane_id"],
    ["NAME_COMMAND", "name_command"],
  ])("fills null for %s", (placeholder, field) => {
    expect(readPromptFields(fill({ ...VALUES, [placeholder]: null }))).toEqual({ ...FIELDS, [field]: null });
  });

  // The handoff file gives the scope and the other items. The docs give the steps.
  it.each([
    ["a scope", /\bscope\b/i],
    ["open issues", /open.issues/i],
    ["a first free item ID", /first.free.item/i],
    ["extra docs", /extra.docs?/i],
    ["a step to read the own name", /read (your|its) own name|PI_SESSION_FILE|ListAgents/i],
  ])("does not name %s", (_name, pattern) => {
    expect(words(body()).join(" ")).not.toMatch(pattern);
  });
});
