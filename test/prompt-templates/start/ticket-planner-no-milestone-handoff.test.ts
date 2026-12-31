import { describe, expect, it } from "vitest";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { words as wordsOf } from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";
import { rulesOf } from "../../helpers/prompts.js";

const NAME = "ticket-planner-no-milestone-handoff";
const path = familyTemplatePath("start", NAME);
const placeholders = [
  "REPO_KEY",
  "INITIAL_NAME",
  "RUN_FOLDER",
  "REPORT_PANE_ID",
  "SCRIPTS_DIR",
  "SESSION_HANDOFF_PATH",
  "SUBAGENT_OVERRIDES",
];
const values = {
  REPO_KEY: "codeguru42/tasker",
  INITIAL_NAME: `Say "hi" \\ it's`,
  RUN_FOLDER: "/data/codeguru42-tasker/say-hi-it-s/ticket-planner/1",
  REPORT_PANE_ID: "w11:pG",
  SCRIPTS_DIR: "/opt/tasker/herdr-scripts",
  SESSION_HANDOFF_PATH: "/data/handoffs/2026-12-25-1530-say-hi-it-s-ticket-planner.md",
  SUBAGENT_OVERRIDES: '{"task":{"model":"opus"}}',
};
const expected = {
  repo_key: "codeguru42/tasker",
  initial_name: `Say "hi" \\ it's`,
  run_folder: "/data/codeguru42-tasker/say-hi-it-s/ticket-planner/1",
  report_pane_id: "w11:pG",
  scripts_dir: "/opt/tasker/herdr-scripts",
  session_handoff_path: "/data/handoffs/2026-12-25-1530-say-hi-it-s-ticket-planner.md",
  subagent_overrides: '{"task":{"model":"opus"}}',
};

// The body on one line, so that a line break does not matter.
const bodyText = () => wordsOf(familyTemplateBody("start", NAME)).join(" ");

describe("prompt-templates/start/ticket-planner-no-milestone-handoff.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    const { description, placeholders: declared } = readPromptTemplate(path);
    expect(Object.keys(declared)).toEqual(placeholders);
    expect(description).toBe(
      "Load this template when you start the new session of a ticket set planner in a handoff.",
    );
  });

  it("fills the exact JSON object before and after the prompt lines join", () => {
    const body = familyTemplateBody("start", NAME);
    expect([...body.matchAll(/```json\n[\s\S]*?\n```/g)]).toHaveLength(1);
    const filled = fillFamilyTemplate("start", NAME, values);
    expect(readPromptFields(filled)).toEqual(expected);
    expect(readPromptFields(filled.split("\n").join(" "))).toEqual(expected);
  });

  it("fills null for a start with no report pane", () => {
    const filled = fillFamilyTemplate("start", NAME, { ...values, REPORT_PANE_ID: null });
    expect(readPromptFields(filled)).toEqual({ ...expected, report_pane_id: null });
  });

  it.each([
    // The stored name
    "do not run `tasker ticket-planner name`",
    // The handoff file
    "so do not wait for a request of the user",
    "If `request.md` is in your run folder, it holds the worked-out request.",
    "Take the first free item id from this file.",
    // The acknowledgment
    "`prompt-templates/planner/ticket-planner-no-milestone-ack.md` with `own_name` and `sender_pane_id`",
    // The work on the request
    "The handoff file names the first of these steps that is not done. Go on at that step.",
  ])("contains: %s", (words) => {
    expect(bodyText()).toContain(words);
  });

  it("gives the start steps in their order", () => {
    const body = bodyText();
    const steps = [
      "docs/dev/shared/handoff.md#the-check-of-the-handoff-folder",
      "prompt-templates/planner/ticket-planner-no-milestone-ack.md",
      "docs/dev/shared/pane-proposals.md#the-list-at-each-start",
      "docs/dev/shared/pane-proposals.md#a-start-after-a-handoff",
    ];
    for (const step of steps) expect(body).toContain(step);
    const positions = steps.map((step) => body.indexOf(step));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("gives the same numbered steps as the first start prompt", () => {
    const steps = rulesOf(familyTemplateBody("start", NAME));
    expect(steps).not.toEqual([]);
    expect(steps).toEqual(rulesOf(familyTemplateBody("start", "ticket-planner-no-milestone")));
  });

  it("links the rules and the steps of the work in their order", () => {
    const links = bodyText().match(/docs\/dev\/planner\.md#[a-z-]+/g) ?? [];
    expect(links).toEqual(
      [
        "#the-ticket-set-planner",
        "#the-request",
        "#the-ticket-list",
        "#the-number-of-the-tickets",
        "#the-yes-and-the-posts",
        "#the-end-of-the-work",
        "#the-abort-of-the-work",
      ].map((anchor) => `docs/dev/planner.md${anchor}`),
    );
  });

  it.each([
    // The parts of a milestone
    "show-spec",
    "show-handoff",
    "final_path",
    "milestone_slug",
    "milestone_title",
    "older_run_folders",
    // The steps of the first start
    "wait for the request",
    "tasker ticket-planner name <name>",
    // The old queue folder
    "pane-proposals/",
    // The old words for the first step
    "does not give as done",
  ])("does not contain: %s", (words) => {
    expect(bodyText()).not.toContain(words);
  });
});
