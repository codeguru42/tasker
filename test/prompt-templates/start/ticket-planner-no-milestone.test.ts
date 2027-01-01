import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { expectOrder, words as wordsOf } from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const NAME = "ticket-planner-no-milestone";
const path = familyTemplatePath("start", NAME);
const placeholders = [
  "REPO_KEY",
  "OWN_NAME",
  "REPORT_PANE_ID",
  "SCRIPTS_DIR",
  "START_VALUES",
  "SUBAGENT_OVERRIDES",
  "NAME_COMMAND",
];
const NAME_COMMAND = "tasker name-codex-session 'ticket-planner-set-a1b2c3'";
const values = {
  REPO_KEY: "codeguru42/tasker",
  OWN_NAME: "ticket-planner-set-a1b2c3",
  REPORT_PANE_ID: "w11:pG",
  SCRIPTS_DIR: "/opt/tasker/herdr-scripts",
  START_VALUES: `'{"model":"o'\\''neill"}'`,
  SUBAGENT_OVERRIDES: '{"task":{"model":"opus"}}',
  NAME_COMMAND,
};
const expected = {
  repo_key: "codeguru42/tasker",
  own_name: "ticket-planner-set-a1b2c3",
  report_pane_id: "w11:pG",
  scripts_dir: "/opt/tasker/herdr-scripts",
  subagent_overrides: '{"task":{"model":"opus"}}',
  name_command: NAME_COMMAND,
};

// The body on one line, so that a line break does not matter.
const bodyText = () => wordsOf(familyTemplateBody("start", NAME)).join(" ");

describe("prompt-templates/start/ticket-planner-no-milestone.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    const { description, placeholders: declared } = readPromptTemplate(path);
    expect(Object.keys(declared)).toEqual(placeholders);
    expect(description).toBe("Load this template when you start a ticket set planner.");
  });

  it("fills the exact JSON object before and after the prompt lines join", () => {
    const body = familyTemplateBody("start", NAME);
    expect([...body.matchAll(/```json\n[\s\S]*?\n```/g)]).toHaveLength(1);
    const filled = fillFamilyTemplate("start", NAME, values);
    expect(readPromptFields(filled)).toEqual(expected);
    expect(readPromptFields(filled.split("\n").join(" "))).toEqual(expected);
  });

  it("fills the quoted start values into the command line with no change", () => {
    const filled = fillFamilyTemplate("start", NAME, values);
    expect(filled.split("\n")).toContain(
      `tasker ticket-planner name <name> --repo <repo_key> --start-values ${values.START_VALUES}`,
    );
    expect(filled.split(values.START_VALUES)).toHaveLength(2);
  });

  it.each([
    ["a start with no report pane", "REPORT_PANE_ID", "report_pane_id"],
    ["a start with no name command", "NAME_COMMAND", "name_command"],
  ])("fills null for %s", (_name, placeholder, field) => {
    const filled = fillFamilyTemplate("start", NAME, { ...values, [placeholder]: null });
    expect(readPromptFields(filled)).toEqual({ ...expected, [field]: null });
  });

  it.each([
    // The acknowledgment
    "report the empty value in this tab, send no acknowledgment, and still wait for the request of the user",
    "If `report_pane_id` is `null`, send no acknowledgment.",
    "`prompt-templates/planner/ticket-planner-no-milestone-ack.md` with `own_name` and `sender_pane_id`",
    // The time before the name
    "you have no folder for your files",
    "list no queue folder and write no question file",
    // The command
    "tasker ticket-planner name <name> --repo <repo_key> --start-values {{START_VALUES}}",
    "The value of `--start-values` is already quoted. Copy it unchanged.",
    "Keep it through a compaction of your context.",
    "Each run before the name is stored uses the same `--start-values` argument, also after a refused name.",
    "Write each inner single quote as `'\\''`.",
    // The four outcomes
    "If the command exits with 0, stdout gives your final name after `name:` and your run folder after `folder:`.",
    "If the command exits with 1 and says that the name is stored, stderr gives the same two values.",
    "Report each failed rename in this tab. Do not run the command again.",
    "If the command exits with 1 and says that this session already has a name, an earlier run stored the name that the error gives. Do not run the command again.",
    "If you do not have this output, report the error in this tab and wait for the user.",
    "If the command exits with 1 and gives neither of these two texts, you have no final name.",
    // A taken name
    "Ask the user for another name and wait. Pick no other name yourself.",
    "If a milestone or a folder already has a name that you picked yourself, pick another name",
    // The run folder
    "If `decisions/` or `questions/question-states.md` is missing there, report the missing path in this tab. Do not make it.",
    "the run folder holds your files",
    // The work on the request
    "`request.md`",
    "ticket list",
    "question pane",
  ])("contains: %s", (words) => {
    expect(bodyText()).toContain(words);
  });

  it("runs the name command one time after a failed name of the Codex session", () => {
    expectOrder(bodyText(), [
      "If the command exits with 1 and says that the name is stored, stderr gives the same two values.",
      "If stderr has a line that starts with `name the Codex session:`, run `tasker name-codex-session <final name>` one time.",
      "If this command exits with 0, start the work on the request.",
      "If it fails, do no work on the request. Report the command and the error in this tab and wait for the user.",
      "The user can ask for the same command again.",
      "Then work on the request of the user.",
    ]);
  });

  it("runs the command again after a block by the sandbox of Codex", () => {
    expectOrder(bodyText(), [
      "you have no final name.",
      "If the sandbox of Codex blocks the command, run it again as [The name step of a Codex session](docs/sessions.md#the-name-step-of-a-codex-session) says.",
      "For each other error, report the error in this tab and wait for the user.",
    ]);
  });

  it("links the steps of the work in their order", () => {
    const links = bodyText().match(/docs\/dev\/planner\.md#[a-z-]+/g) ?? [];
    const parts = [
      "#the-request",
      "#the-number-of-the-tickets",
      "#the-yes-and-the-posts",
      "#the-end-of-the-work",
      "#the-abort-of-the-work",
    ].map((anchor) => `docs/dev/planner.md${anchor}`);
    expect(links.filter((link) => parts.includes(link))).toEqual(parts);
  });

  it("does not say that the later work has no rule", () => {
    expect(bodyText()).not.toContain("gives no rule for the later work");
  });

  it("names no part of a milestone and no old queue folder", () => {
    const body = bodyText();
    for (const words of ["show-spec", "show-handoff", "final_path", "milestone_title", "pane-proposals/"]) {
      expect(body).not.toContain(words);
    }
  });
});
