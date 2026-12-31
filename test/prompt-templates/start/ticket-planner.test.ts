import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { checkPromptTemplate, readPromptTemplate } from "../../../src/prompts/template-file.js";
import { markdownSection, readDoc, words as wordsOf } from "../../helpers/doc-text.js";
import { readPromptFields } from "../../helpers/prompt-blocks.js";
import { familyTemplateBody, familyTemplatePath, fillFamilyTemplate } from "../../helpers/prompt-templates.js";

const path = familyTemplatePath("start", "ticket-planner");
const placeholders = [
  "REPO_KEY",
  "INITIAL_NAME",
  "MILESTONE_SLUG",
  "MILESTONE_TITLE",
  "FINAL_PATH",
  "RUN_FOLDER",
  "OLDER_RUN_FOLDERS",
  "REPORT_PANE_ID",
  "SCRIPTS_DIR",
  "SESSION_HANDOFF_PATH",
  "SUBAGENT_OVERRIDES",
];
const values = {
  REPO_KEY: "codeguru42/tasker",
  INITIAL_NAME: 'Say "hi" \\ it\'s',
  MILESTONE_SLUG: "say-hi-its",
  MILESTONE_TITLE: 'say "hi":\nit\'s',
  FINAL_PATH: "/data/codeguru42-tasker/say-hi-its/spec-planners/final",
  RUN_FOLDER: "/data/codeguru42-tasker/say-hi-its/ticket-planner/3",
  OLDER_RUN_FOLDERS:
    "/data/codeguru42-tasker/say-hi-its/ticket-planner/2\n/data/codeguru42-tasker/say-hi-its/ticket-planner/1",
  REPORT_PANE_ID: "w11:pG",
  SCRIPTS_DIR: "/opt/tasker/herdr-scripts",
  SESSION_HANDOFF_PATH: "/data/codeguru42-tasker/handoffs/2026-12-25-1530-say-hi-its-ticket-planner.md",
  SUBAGENT_OVERRIDES: '{"task":{"model":"opus"}}',
};
const expected = {
  repo_key: "codeguru42/tasker",
  initial_name: 'Say "hi" \\ it\'s',
  milestone_slug: "say-hi-its",
  milestone_title: 'say "hi":\nit\'s',
  final_path: "/data/codeguru42-tasker/say-hi-its/spec-planners/final",
  run_folder: "/data/codeguru42-tasker/say-hi-its/ticket-planner/3",
  older_run_folders:
    "/data/codeguru42-tasker/say-hi-its/ticket-planner/2\n/data/codeguru42-tasker/say-hi-its/ticket-planner/1",
  report_pane_id: "w11:pG",
  scripts_dir: "/opt/tasker/herdr-scripts",
  session_handoff_path: "/data/codeguru42-tasker/handoffs/2026-12-25-1530-say-hi-its-ticket-planner.md",
  subagent_overrides: '{"task":{"model":"opus"}}',
};

describe("prompt-templates/start/ticket-planner.md", () => {
  it("has valid front matter and declares each placeholder", () => {
    expect(checkPromptTemplate(path)).toEqual([]);
    expect(Object.keys(readPromptTemplate(path).placeholders)).toEqual(placeholders);
  });

  // Case 10
  it("names the milestone slug in the front matter and in the JSON field", () => {
    const text = readFileSync(path, "utf8");
    expect(text).toContain("\n  MILESTONE_SLUG: The milestone slug.\n");
    expect(text).not.toContain("PLANNER_SLUG");
    const filled = fillFamilyTemplate("start", "ticket-planner", values);
    expect(readPromptFields(filled)).toMatchObject({ milestone_slug: "say-hi-its" });
    expect(filled).not.toContain("planner_slug");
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

  it.each([
    ["a start with no report pane", "REPORT_PANE_ID", "report_pane_id"],
    ["a start with no handoff file", "SESSION_HANDOFF_PATH", "session_handoff_path"],
    ["a start after a handoff, which has no milestone title", "MILESTONE_TITLE", "milestone_title"],
    ["a start with no older run", "OLDER_RUN_FOLDERS", "older_run_folders"],
  ])("fills null for %s", (_name, placeholder, field) => {
    const filled = fillFamilyTemplate("start", "ticket-planner", { ...values, [placeholder]: null });
    expect(readPromptFields(filled)).toEqual({ ...expected, [field]: null });
  });

  it("says in the front matter when the title and the handoff file are null", () => {
    expect(readPromptTemplate(path).placeholders).toMatchObject({
      MILESTONE_TITLE: "The exact title of the milestone in the issue tracker, or null after a handoff.",
      SESSION_HANDOFF_PATH: "The absolute path of the handoff file of the old session, or null.",
    });
  });

  it("describes the folder of the run and the folders of the older runs in the front matter", () => {
    expect(readPromptTemplate(path).placeholders).toMatchObject({
      RUN_FOLDER: "The absolute path of the run folder of this ticket planner.",
      OLDER_RUN_FOLDERS:
        "The absolute paths of the run folders of the older runs, one on each line and the newest first, or null.",
    });
  });

  it.each([
    "The `session_handoff_path` field gives the absolute path of the handoff file that the old session of this ticket planner wrote, or `null`.",
    "If it is not `null`, this start is a start after a handoff. Work from this file.",
    "The handoff note of the spec is another file.",
    "Right after the start reads and before the acknowledgment step, do [The check of the handoff folder](docs/dev/shared/handoff.md#the-check-of-the-handoff-folder).",
    "This file is the file of the first message. Read the file right after the list of the pane proposal files.",
    "`milestone_title` is then `null`. Take the exact title of the milestone and the first free item id from this file.",
    "Use this title in each place that names `milestone_title`.",
    "Do no step again that the file gives as done.",
  ])("gives this part of a start after a handoff: %s", (words) => {
    expect(wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ")).toContain(words);
  });

  it("names no spec planner as the starter of the session", () => {
    const text = readFileSync(path, "utf8");
    expect(readPromptTemplate(path).description).toBe(
      "Load this template when you start a milestone planner.",
    );
    expect(text).not.toMatch(/spec_planner_pane_id/i);
    expect(text).not.toContain("A later milestone replaces");
  });

  it("takes the milestone title from the prompt and waits for no title", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    expect(body).toContain("The `milestone_title` field gives the exact title of the milestone.");
    expect(body).toContain("After both reads succeed, do the steps of the ticket list below with `milestone_title`.");
    expect(body).not.toMatch(/waits? for the (?:milestone )?title/);
    expect(body).not.toContain("supplies the milestone title");
    expect(body).not.toContain("have the milestone title");
  });

  it("sends the ack only to a report pane, with the own name", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    expect(body).toContain("If `report_pane_id` is `null`, send no acknowledgment and go on with the next step.");
    expect(body).toContain("`milestone_slug`, `own_name` and `sender_pane_id`");
    expect(body).toContain("Send it to `report_pane_id` with `<scripts_dir>/send-pane-message.js`.");
  });

  it("takes each herdr script from the scripts folder", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    expect(body).toContain("The `scripts_dir` field gives the folder of the herdr scripts.");
    expect(body).toContain("Take the path of each herdr script from `scripts_dir`");
  });

  it("reports a missing decisions folder or state file and makes neither", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    expect(body).toContain(
      "If `decisions/` or `questions/question-states.md` is missing there, report the missing path in this tab. Do not make it.",
    );
  });

  it("documents the start, reads, acknowledgment, and gap command", () => {
    const body = familyTemplateBody("start", "ticket-planner");
    expect(body).toContain("You are a milestone planner, the ticket planner of one milestone.");
    expect(body).toContain("AGENTS.md");
    expect(body).toContain("docs/planner.md");
    expect(body).toContain("docs/dev/planner-subagent/planner-subagent.md");
    expect(body).toContain("report_pane_id");
    expect(body).toContain("spec.md");
    expect(body).toContain("handoff.md");
    expect(body).toContain("`$HERDR_PANE_ID` of your shell");
    expect(body).not.toMatch(/milestone_name/i);
    expect(body).not.toMatch(/create (?:or select|a) milestone/i);
  });

  it("gives the points file to a follow up spec planner and links the steps at its final report", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    expect(body).toContain(
      'tasker spec-planner start <initial_name> --repo <repo_key> --points <points_file> --new-tab --report-to "$HERDR_PANE_ID"',
    );
    expect(body).toContain("docs/dev/planner.md#the-final-report-of-a-follow-up-spec-planner");
  });

  it("gives the steps for the outside proposals one time, as a part of the reconcile", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    const steps =
      "After you run both commands again, do [the reconcile](docs/dev/planner.md#the-reconcile). As a part of it, do the steps for the outside proposals again. Then start the planner subagents of the planned tickets and of the waiting proposal files. This start needs no go of the user.";
    expect(body).toContain(steps);
    const link = body.indexOf("docs/dev/planner.md#the-final-report-of-a-follow-up-spec-planner");
    expect(link).toBeGreaterThan(-1);
    expect(body.indexOf(steps)).toBeGreaterThan(link);
    expect(body.split("do the steps for the outside proposals again")).toHaveLength(2);
  });

  it("names the check before a retry right after the start command", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    const retry =
      "After a start error, do not run the command again at once. First do the check before a retry that [Start in a new tab](skills/tasker/references/spec-planner.md#start-in-a-new-tab) gives.";
    expect(body).toContain(
      `--report-to "$HERDR_PANE_ID" \`\`\` ${retry} The follow up spec planner sends one ack to this session.`,
    );
    // The link target exists, and its section gives the check.
    const section = markdownSection(readDoc("skills/tasker/references/spec-planner.md"), "Start in a new tab");
    expect(wordsOf(section ?? "").join(" ")).toContain(
      "Before a retry, the agent that ran the start runs `herdr agent get <pane id>`",
    );
  });

  it("says how to read the ack of a follow up spec planner", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    const ack =
      "The follow up spec planner sends one ack to this session. The ack starts with `SPEC-PLANNER: ACK.` and gives the own name and the pane ID of the spec planner. The ack proves the start, also after a start error of the command. It is not the final report, so do not read the spec and the handoff note again for it.";
    expect(body).toContain(ack);
    expect(body.indexOf(ack)).toBeGreaterThan(body.indexOf("tasker spec-planner start"));
    expect(body.indexOf(ack)).toBeLessThan(body.indexOf("restore newlines from"));
  });

  it("sends the ack of a final report before the new read of both files", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    const places = [
      "When you recognize a follow up spec planner's report",
      "restore newlines from",
      "[The ack of a final report](docs/dev/planner.md#the-ack-of-a-final-report)",
      "Run both commands again.",
    ].map((words) => body.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("reads the approved spec and the handoff note with the commands", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    expect(body).toContain("tasker spec-planner show-spec <initial_name> --repo <repo_key>");
    expect(body).toContain("tasker spec-planner show-handoff <initial_name> --repo <repo_key>");
    expect(body).not.toContain("Read `spec.md` and `handoff.md` at `final_path`");
    expect(body).not.toContain("Read both files at `final_path`");
    expect(body).toContain('"final_path": {{FINAL_PATH}}');
  });

  it("names the field of the run folder and no folder of run 1", () => {
    const body = wordsOf(familyTemplateBody("start", "ticket-planner")).join(" ");
    expect(body).toContain("The `run_folder` field gives the absolute path of your run folder.");
    expect(body).not.toContain("ticket-planner/1/");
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

describe("the ticket list in prompt-templates/start/ticket-planner.md", () => {
  const body = familyTemplateBody("start", "ticket-planner").replace(/\s+/g, " ");

  it("gives the list, the reviews, the yes and the planner subagents in this order", () => {
    const places = [
      "list the pane proposal files of `proposals/` in your run folder",
      "Start a ticket list subagent",
      "Run at most three reviews",
      "Show the list to the user",
      "Wait for the yes",
      "After the yes, give the milestone tickets to planner subagents",
    ].map((words) => body.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("names the steps for the queue that the linked section puts in order", () => {
    expect(body).toContain(
      "It gives the order of the state file, the rows with an old path, the files with no field, the notice and the question.",
    );
  });

  it("gives no ticket to a planner subagent right after the milestone title", () => {
    expect(body).not.toContain("Then give milestone tickets to planner subagents.");
  });

  it.each([
    "also not for a waiting pane proposal file",
    "Never edit the spec.",
    "Tell the user the gap in your own question pane and wait",
    "follow up spec planner",
    "docs/dev/planner.md#the-ticket-list",
    "docs/dev/planner.md#a-gap-in-the-approved-spec",
  ])("contains: %s", (words) => {
    expect(body).toContain(words);
  });

  it("runs the command only for a spec that must change, not for each gap of the user", () => {
    expect(body).toContain(
      "If the user finds a gap, do the same steps for it. If the user decides that the spec must change, run this command in this session's pane.",
    );
  });

  it("does not run the command right after the user finds a gap", () => {
    expect(body).not.toContain("If the user finds a gap, or decides");
  });

  it("stops the planning before the command of a follow up spec planner", () => {
    const stop = body.indexOf("stop your planning");
    expect(stop).toBeGreaterThanOrEqual(0);
    expect(body.indexOf("tasker spec-planner start")).toBeGreaterThan(stop);
  });
});

describe("the outside proposals in prompt-templates/start/ticket-planner.md", () => {
  const body = familyTemplateBody("start", "ticket-planner").replace(/\s+/g, " ");

  it("handles the outside proposals after the pane proposal list and before the ticket list", () => {
    const list = body.indexOf("list the pane proposal files of `proposals/` in your run folder");
    const outside = body.indexOf("After both reads succeed, handle the outside proposals");
    const ticketList = body.indexOf("Start a ticket list subagent");
    expect(list).toBeGreaterThan(-1);
    expect(outside).toBeGreaterThan(list);
    expect(ticketList).toBeGreaterThan(outside);
  });

  it.each([
    "docs/dev/shared/pane-proposals.md#the-states-of-the-outside-proposals",
    "first copy the rows of the older runs",
    "do the steps for the outside proposals again",
  ])("contains: %s", (words) => {
    expect(body).toContain(words);
  });
});
